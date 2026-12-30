"""Read public listings for this draw only. No cache, credentials or media requests."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.client import HTTPException
import json
import random
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree as ET


MAX_BYTES = 2 * 1024 * 1024
MAX_ITEMS = 8
POPULAR = 'https://api.bilibili.com/x/web-interface/popular?pn=1&ps=20'
SECTIONS = {'tech', 'knowledge', 'food', 'handmake', 'sports', 'animal'}
XHS = 'https://www.xiaohongshu.com'
XHS_LIST = r'https://fe\.xiaohongshu\.com/ditto/vincent/[0-9a-f]{32}'
NOTE_ID = r'[0-9a-f]{24}'
CHANNEL_ID = r'UC[A-Za-z0-9_-]{22}'
ATOM = '{http://www.w3.org/2005/Atom}'
YT = '{http://www.youtube.com/xml/schemas/2015}'


class Unavailable(Exception):
    """A short, safe reason for a manual channel check."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        fp.close()
        raise Unavailable('公开入口要求跳转，需回原渠道核查')


def fetch(url, types):
    request = Request(url, headers={'User-Agent': 'Again/1.0 (public learning channel previews)',
                                   'Accept-Encoding': 'identity'})
    with build_opener(NoRedirect()).open(request, timeout=8) as response:
        if response.status != 200 or response.geturl() != url:
            raise Unavailable('未能直接访问公开入口')
        if response.headers.get_content_type() not in types:
            raise Unavailable('入口没有返回预期的公开列表')
        if response.headers.get('Content-Encoding', 'identity').lower() != 'identity':
            raise Unavailable('入口返回了不支持的编码')
        if int(response.headers.get('Content-Length', 0)) > MAX_BYTES:
            raise Unavailable('公开列表超过大小限制')
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise Unavailable('公开列表超过大小限制')
        return body.decode('utf-8-sig')


def clean(value):
    if not isinstance(value, str) or re.search(r'[\ud800-\udfff]', value):
        return ''
    return ' '.join(value.split())


def local_date(value):
    """Only a timezone-aware timestamp or a Unix publication time is evidence."""
    try:
        if type(value) is int and value > 0:
            stamp = datetime.fromtimestamp(value, timezone.utc)
        elif isinstance(value, str):
            stamp = datetime.fromisoformat(value.replace('Z', '+00:00'))
        else:
            return None
        if stamp.tzinfo is not None:
            return stamp.astimezone().date().isoformat()
    except (OSError, OverflowError, ValueError):
        return None


def item(url, title, account, creator, published=None):
    title, creator = clean(title), clean(creator)
    if not title or not creator or not account or len(title) > 500 or len(creator) > 150:
        return None
    result = dict(url=url, title=title, account=account, creator=creator)
    if published:
        result['published'] = published
    return result


def youtube(feed, account):
    if '<!DOCTYPE' in feed or '<!ENTITY' in feed:
        raise Unavailable('频道订阅格式不受支持')
    root = ET.fromstring(feed)
    # The feed-level ID sometimes omits UC. Each entry must contain the full ID.
    if root.tag != ATOM + 'feed' or root.findtext(YT + 'channelId') not in (account, account[2:]):
        raise Unavailable('订阅与所选频道不符')
    for entry in root.findall(ATOM + 'entry'):
        video = entry.findtext(YT + 'videoId', '')
        if entry.findtext(YT + 'channelId') != account or not re.fullmatch(r'[\w-]{11}', video, re.ASCII):
            continue
        yield item('https://www.youtube.com/watch?v=' + video, entry.findtext(ATOM + 'title'),
                   account, entry.findtext(ATOM + 'author/' + ATOM + 'name'),
                   local_date(entry.findtext(ATOM + 'published')))


def bili_item(video, title, account, creator, published=None):
    if not re.fullmatch(r'BV[A-Za-z0-9]{10}', clean(video)) or not re.fullmatch(r'[1-9][0-9]{0,19}', str(account)):
        return None
    return item('https://www.bilibili.com/video/' + clean(video), title, str(account), creator, published)


def popular(body):
    data = json.loads(body)
    if data.get('code') != 0:
        raise Unavailable('平台未提供公开榜单')
    for row in data['data']['list']:
        owner = row.get('owner') or {}
        yield bili_item(row.get('bvid'), row.get('title'), owner.get('mid'),
                        owner.get('name'), local_date(row.get('pubdate')))


class BiliCards(HTMLParser):
    """Use the title and uploader from the same visible card. Dates omit the year."""
    def __init__(self):
        super().__init__()
        self.items = []
        self.title = self.video = self.account = ''

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get('class') or '').split()
        href = (a.get('href') or '').split('?')[0]
        if 'bili-video-card__title' in classes:
            self.title, self.video, self.account = a.get('title'), '', ''
        elif tag == 'a' and self.title:
            video = re.fullmatch(r'(?:https:)?//www\.bilibili\.com/video/(BV[A-Za-z0-9]{10})/?', href)
            author = re.fullmatch(r'(?:https:)?//space\.bilibili\.com/([0-9]+)/?', href)
            if video:
                self.video = video[1]
            elif author and 'bili-video-card__author' in classes and self.video:
                self.account = author[1]
        elif tag == 'span' and self.account and a.get('title'):
            name = a['title'].rsplit(' · ', 1)[0]
            self.items.append(bili_item(self.video, self.title, self.account, name))
            self.title = self.video = self.account = ''

    def handle_endtag(self, tag):
        if tag == 'a':
            self.account = ''


def section(body):
    parser = BiliCards()
    parser.feed(body)
    parser.close()
    return parser.items


def embedded(body, key):
    # Read only a JSON object in the public page. Never run page scripts.
    match = re.search(r'window\.' + key + r'\s*=\s*', body)
    if not match:
        raise Unavailable('页面未展示可读取的公开列表')
    raw = body[match.end():].split('</script>', 1)[0]
    if key == '__INITIAL_STATE__':
        # Some author pages use undefined for empty properties outside strings.
        raw = re.sub(r'"(?:[^"\\]|\\.)*"|\bundefined\b',
                     lambda m: 'null' if m[0] == 'undefined' else m[0], raw)
    return json.JSONDecoder().raw_decode(raw)[0]


def note(note_id, title, uid, name):
    if re.fullmatch(NOTE_ID, clean(note_id)) and re.fullmatch(NOTE_ID, clean(uid)):
        return item(XHS + '/explore/' + clean(note_id), title, clean(uid), name)


def collection(body):
    state = embedded(body, '__SETUP_SERVER_STATE__')
    todo = [state['DSL']['componentsTree']]
    while todo:
        node = todo.pop()
        if isinstance(node, list):
            todo.extend(reversed(node))
        elif isinstance(node, dict):
            if node.get('name') in ('@xhs/onix-ditto-row-slide-notes', '@xhs/onix-ditto-dual-column-notes'):
                for card in node['props']['cards']:
                    yield note(card.get('noteId'), card.get('title'), card.get('userId'), card.get('nickname'))
            else:
                todo.extend(reversed(node.values()))


def xhs_author(body, account):
    data = embedded(body, '__INITIAL_STATE__')['user']
    for group in data['notes']:
        for row in group if isinstance(group, list) else [group]:
            card = row.get('noteCard') or {}
            author = card.get('user') or {}
            if author.get('userId') == account:
                yield note(row.get('id'), card.get('displayTitle') or card.get('title'),
                           account, author.get('nickname') or author.get('nickName'))


def listing(channel):
    platform, route = channel.get('platform'), channel.get('route')
    account, profile = channel.get('account', ''), channel.get('profile', '')
    if not isinstance(profile, str) or not isinstance(account, str):
        raise Unavailable('渠道标识格式错误')
    if platform == 'YouTube' and route == 'author' and re.fullmatch(CHANNEL_ID, account):
        if profile == 'https://www.youtube.com/channel/' + account:
            url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + account
            return youtube(fetch(url, {'application/atom+xml', 'application/xml', 'text/xml'}), account)
    if platform == '小红书':
        if route == 'collection' and re.fullmatch(XHS_LIST, profile):
            return collection(fetch(profile, {'text/html'}))
        if route == 'author' and re.fullmatch(NOTE_ID, account) and profile == XHS + '/user/profile/' + account:
            return xhs_author(fetch(profile, {'text/html'}), account)
    if platform == 'B站':
        if route == 'popular' and profile == POPULAR:
            return popular(fetch(POPULAR, {'application/json'}))
        if route == 'section' and profile in {'https://www.bilibili.com/c/' + s + '/' for s in SECTIONS}:
            return section(fetch(profile, {'text/html'}))
        if route == 'author':
            raise Unavailable('请回 UP 主空间核查公开投稿')
    raise Unavailable('渠道地址或类型不在公开读取范围')


def inspect(channel):
    result = {'channel': channel['id'], 'items': []}
    seen = set()
    try:
        for row in listing(channel):
            if row and row['url'] not in seen:
                seen.add(row['url'])
                result['items'].append(row)
                if len(seen) >= (MAX_ITEMS if channel['route']=='author' else 80):
                    break
        # A locked sample avoids taking only the first cards on every public chart.
        if len(seen)>MAX_ITEMS:
            result['items']=random.Random(channel.get('sample',0)).sample(result['items'],MAX_ITEMS)
        if not seen:
            result['problem'] = '未找到能核对作者和题名的条目，请回原渠道查看'
    except Unavailable as exc:
        result['problem'] = str(exc)
    except HTTPError as exc:
        exc.close()
        result['problem'] = f'公开入口返回 HTTP {exc.code}，请回原渠道查看'
    except (URLError, OSError, HTTPException):
        result['problem'] = '暂时无法连接公开入口，请回原渠道查看'
    except (ValueError, LookupError, TypeError, AttributeError, RecursionError, ET.ParseError):
        result['problem'] = '公开列表结构无法识别，请回原渠道查看'
    return result


def main():
    raw = sys.stdin.buffer.read(65537)
    try:
        if len(raw) > 65536:
            raise ValueError()
        rows = json.loads(raw.decode('utf-8-sig'))
        if not isinstance(rows, list) or not 1 <= len(rows) <= 8 or not all(
            isinstance(c, dict) and 0 < len(clean(c.get('id'))) <= 128 for c in rows
        ):
            raise ValueError()
    except (ValueError, RecursionError):
        sys.exit('请输入 1 至 8 个已选渠道组成的 JSON 数组')
    with ThreadPoolExecutor(max_workers=3) as pool:
        output = list(pool.map(inspect, rows))
    sys.stdout.buffer.write((json.dumps(output, ensure_ascii=False) + '\n').encode('utf-8'))


if __name__ == '__main__':
    main()
