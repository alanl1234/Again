"""Inspect public metadata for explicitly selected works, without fetching media."""
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin, urlencode, parse_qs, urlunsplit
from urllib.request import build_opener, Request, HTTPRedirectHandler
from urllib.error import HTTPError
import datetime, json, re, sys, zlib

PLATFORMS={
    'B站':('www.bilibili.com','bilibili.com','m.bilibili.com','b23.tv'),
    'YouTube':('www.youtube.com','youtube.com','m.youtube.com','youtu.be'),
    '小红书':('www.xiaohongshu.com','xiaohongshu.com','m.xiaohongshu.com','xhslink.com'),
    '优酷':('v.youku.com',),'腾讯视频':('v.qq.com',),'爱奇艺':('www.iqiyi.com','m.iqiyi.com'),
    '芒果TV':('www.mgtv.com','m.mgtv.com'),'央视网':('tv.cctv.com',),'Vimeo':('vimeo.com','www.vimeo.com')
}
DIRECT={
    'B站':r'/(?:video/(?:BV[a-zA-Z0-9]{10}|av\d+)|(?:bangumi|cheese)/play/(?:ep|ss)\d+)/?',
    '小红书':r'/(?:explore|discovery/item)/[a-fA-F0-9]{24}/?',
    '优酷':r'/v_show/id_[a-zA-Z0-9_%=-]+(?:\.html)?',
    '腾讯视频':r'/x/(?:cover/\w+(?:/\w+)?|page/\w+)\.html',
    '爱奇艺':r'/(?:v|w|a)_[\w-]+\.html',
    '芒果TV':r'/[bh]/\d+(?:/\d+)?\.html',
    '央视网':r'/\d{4}/\d{2}/\d{2}/VIDE[\w-]+\.shtml',
    'Vimeo':r'/\d+/?'
}
SHORT={'xhslink.com','b23.tv'}
MISSING_STATE='未读到作品主体元数据，无法核对 ID 和发布日期'

class MetadataGap(Exception):
    """A fixed, local diagnostic. Never surface arbitrary page text as the error."""

def canonical(raw,expected=None):
    if not isinstance(raw,str) or re.search(r'[\x00-\x20\x7f\\]',raw):raise ValueError
    u=urlsplit(raw)
    if u.scheme not in ('https','http') or u.netloc.lower()!=u.hostname:raise ValueError
    p=next((k for k,v in PLATFORMS.items() if u.hostname in v),None)
    if not p or expected and expected!=p:raise ValueError
    query=parse_qs(u.query,keep_blank_values=True)
    path=u.path
    keep={}
    host=u.hostname
    if host in SHORT:
        if not re.fullmatch(r'/(?:[a-z]/)?[A-Za-z0-9_-]{4,40}/?',path):raise ValueError
    elif p=='YouTube':
        if path=='/watch' and host!='youtu.be':video=query.get('v',[''])[0]
        else:
            m=re.fullmatch(r'/([\w-]{11})/?' if host=='youtu.be' else r'/(?:shorts|live)/([\w-]{11})/?',path)
            video=m[1] if m else ''
        if not re.fullmatch(r'[a-zA-Z0-9_-]{11}',video) or query.get('v',[video])!=[video]:raise ValueError
        keep['v']=video
        host='www.youtube.com'
        path='/watch'
    elif not re.fullmatch(DIRECT[p],path):raise ValueError
    if p=='B站' and host not in SHORT:
        host='www.bilibili.com'
        if 'p' in query:
            if len(query['p'])!=1 or not re.fullmatch('[1-9][0-9]{0,4}',query['p'][0]):raise ValueError
            keep['p']=query['p'][0]
    if p in ('B站','YouTube') and host not in SHORT:
        t=query.get('t',query.get('start',[u.fragment.removeprefix('t=')]))[0]
        if t and re.fullmatch(r'(?=\d)(?:\d+h)?(?:\d+m)?(?:\d+s?)?',t):keep['t']=t
    return p,urlunsplit(('https',host,path,urlencode(keep),''))

def redirect_target(url,location,site):
    _,dest=canonical(urljoin(url,location),site)
    before,after=urlsplit(url),urlsplit(dest)
    # A short link may resolve to a work. A work may not silently become another.
    if before.hostname not in SHORT:
        source,target=before.path.rstrip('/'),after.path.rstrip('/')
        av_to_bv=(site=='B站' and re.fullmatch('/video/av[0-9]+',source)
                  and re.fullmatch('/video/BV[A-Za-z0-9]{10}',target))
        if after.hostname in SHORT or (source!=target and not av_to_bv):raise ValueError
        if site in ('B站','YouTube'):
            key='p' if site=='B站' else 'v'
            if parse_qs(before.query).get(key,['1'])!=parse_qs(after.query).get(key,['1']):raise ValueError
    return dest

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):return None

class Head(HTMLParser):
    def __init__(self,site=None):
        super().__init__()
        self.title='';self.meta={};self.in_title=False
        self.site=site
        self.script=None
        self.state=None
        self.videos=[]
        self.release=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='title':self.in_title=True
        if tag=='script':self.script=a.get('type') or ''
        if tag=='meta':
            k=a.get('property') or a.get('name') or a.get('itemprop')
            if k in ('og:title','author','uploadDate','datePublished','duration') and a.get('content'):
                self.meta[k]=a['content'][:240]
            if k=='video:release_date' and a.get('content'):self.release.append(a['content'])
        if tag=='link' and a.get('itemprop')=='name' and a.get('content'):self.meta['author']=a['content'][:160]
    def handle_endtag(self,tag):
        if tag=='title':self.in_title=False
        if tag=='script':self.script=None
    def handle_data(self,data):
        if self.in_title:self.title+=data
        if self.script is None or self.site not in ('B站','YouTube'):return
        if self.site=='B站' and self.script=='application/ld+json':
            try:info=json.loads(data)
            except ValueError:return
            if isinstance(info,dict) and info.get('@type')=='VideoObject':self.videos.append(info)
            return
        # Read only the top-level assignment. Never execute JS or search recommendations.
        variable=r'window\.__INITIAL_STATE__' if self.site=='B站' else r'var\s+ytInitialData'
        start=re.match(r'\s*'+variable+r'\s*=\s*(?=\{)',data)
        if start:
            if self.state is not None:raise MetadataGap('作品主体元数据重复，无法唯一确认')
            try:self.state=json.JSONDecoder().raw_decode(data,start.end())[0]
            except ValueError:raise MetadataGap('作品主体元数据不完整，无法核对发布日期') from None

def read_head(response,site=None):
    encoding=response.headers.get('Content-Encoding','identity').strip().lower()
    if encoding not in ('identity','','gzip','deflate'):raise ValueError('unsupported encoding')
    decoder=zlib.decompressobj(31 if encoding=='gzip' else 15) if encoding in ('gzip','deflate') else None
    head=bytearray()
    # YouTube's public metadata is below </head>. Bound both wire and inflated data.
    limit={'YouTube':2560*1024,'B站':1536*1024}.get(site,384*1024)
    remaining=limit
    while remaining>0:
        buf=response.read(min(remaining,16384))
        if not buf:break
        remaining-=len(buf)
        offset=len(head)
        head.extend(decoder.decompress(buf,limit-len(head)) if decoder else buf)
        if site!='YouTube' and b'</head>' in head[max(offset-7,0):].lower():break
        if len(head)>=limit or (decoder and decoder.eof):break
    page=head.decode(response.headers.get_content_charset() or 'utf-8','replace')
    return page if site=='YouTube' else re.split('</head>',page,1,flags=re.I)[0]

def yt_day(text):
    # The watch page localizes month names and does not supply a timezone here.
    months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
    text=re.sub(r'^(?:Premiered(?: on)?|Streamed live on) ','',text or '').replace('Sept ','Sep ')
    text=re.sub(r'^([A-Z][a-z]{2}) (\d{1,2}), ',r'\2 \1 ',text)
    match=re.fullmatch(r'(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})',text)
    if not match or match[2] not in months:raise MetadataGap('缺少可核的 YouTube 绝对发布日期')
    return datetime.date(int(match[3]),months.index(match[2])+1,int(match[1]))

def youtube_metadata(parser,url,result):
    root=parser.state
    video=parse_qs(urlsplit(url).query)['v'][0]
    if root.get('currentVideoEndpoint',{}).get('watchEndpoint',{}).get('videoId')!=video:
        raise MetadataGap('YouTube 当前视频 ID 缺失或与指定作品不符')
    content=root['contents']['twoColumnWatchNextResults']['results']['results']['contents']
    primary,=[item['videoPrimaryInfoRenderer'] for item in content if 'videoPrimaryInfoRenderer' in item]
    owner,=[item['videoSecondaryInfoRenderer']['owner']['videoOwnerRenderer']
            for item in content if 'videoSecondaryInfoRenderer' in item]
    channel=owner['navigationEndpoint']['browseEndpoint']['browseId']
    if not re.fullmatch(r'UC[\w-]{22}',channel,re.ASCII):raise MetadataGap('无法确认 YouTube 原频道 ID')
    def label(obj):
        return obj.get('simpleText') or ''.join(run.get('text','') for run in obj.get('runs',[])).strip()
    title,author=label(primary['title']),label(owner['title'])
    if not title or not author:raise MetadataGap('缺少视频原题或作者信息')
    result.update(title=title[:240],metadata={'videoId':video,'channelId':channel,'author':author[:160]})
    dates=[]
    for panel in root.get('engagementPanels',[]):
        section=panel.get('engagementPanelSectionListRenderer',{}).get('content',{})
        for item in section.get('structuredDescriptionContentRenderer',{}).get('items',[]):
            if 'videoDescriptionHeaderRenderer' in item:
                dates.append(item['videoDescriptionHeaderRenderer'].get('publishDate',{}).get('simpleText'))
    if not dates:raise MetadataGap('YouTube 简介缺少 publishDate，不能交叉核对')
    day=yt_day(primary.get('dateText',{}).get('simpleText'))
    if any(yt_day(value)!=day for value in dates):raise MetadataGap('YouTube 日期字段冲突')
    result.update(published=day.isoformat(),dateBasis='原页 publishDate 与 dateText 一致，按页面显示日，时区未标明')

def bili_metadata(parser,url,original,result):
    item=parser.state['videoData']
    bv=item.get('bvid','')
    identifiers=(bv,'av'+str(item.get('aid','')))
    for link in (original,url):
        if urlsplit(link).path.rstrip('/').split('/')[-1] not in identifiers:
            raise MetadataGap('B站稿件 ID 与指定作品不符')
    mid=str(item['owner'].get('mid',''))
    if not re.fullmatch(r'BV[A-Za-z0-9]{10}',bv) or not re.fullmatch('[1-9][0-9]*',mid):
        raise MetadataGap('缺少 B站稿件 BV 号或作者 MID')
    if len(parser.videos)!=1:raise MetadataGap('无法定位唯一的 B站 VideoObject')
    info=parser.videos[0]
    if (info.get('url','').rstrip('/')!='https://www.bilibili.com/video/'+bv
            or info.get('author',{}).get('url','').rstrip('/')!='https://space.bilibili.com/'+mid):
        raise MetadataGap('B站稿件 BV 号或作者 MID 与作品结构化数据不符')
    part=int(parse_qs(urlsplit(url).query).get('p',['1'])[0])
    if part>1 and not any(x.get('page')==part for x in item.get('pages',[])):
        raise MetadataGap('无法确认指定分 P')
    if not item.get('title') or not item['owner'].get('name'):raise MetadataGap('缺少 B站稿件原题或作者信息')
    result.update(title=item['title'][:240],metadata={'videoId':bv,'ownerMid':mid,'author':item['owner']['name'][:160]})
    timestamp=item.get('pubdate')
    if type(timestamp) is not int or timestamp<=0 or not info.get('datePublished'):
        raise MetadataGap('缺少 B站 pubdate 或 datePublished')
    local=datetime.timezone(datetime.timedelta(hours=8))
    instant=datetime.datetime.fromtimestamp(timestamp,local)
    dates=[obj[key] for obj in (info,parser.meta) for key in ('datePublished','uploadDate') if key in obj]
    for value in dates+parser.release:
        check=datetime.datetime.fromisoformat(value.replace('Z','+00:00'))
        if check.tzinfo is None or check!=instant:raise MetadataGap('B站日期字段冲突或时区缺失')
    result.update(published=instant.astimezone().date().isoformat(),publishedAt=instant.isoformat(),
                  dateBasis='原页 pubdate 与 datePublished 一致，UTC+8 时间已换算本地日，仅整稿，分 P 日期未核')

def inspect_page(raw):
    result={'status':'待人工核对','date':datetime.date.today().isoformat(),'scope':'仅公开元数据，未核实画面、字幕或可播放性'}
    try:site,url=canonical(raw)
    except Exception:return dict(result,reason='非支持的公开作品或分享地址')
    result['site']=site
    original=None
    opener=build_opener(NoRedirect())
    for _ in range(4):
        short=urlsplit(url).hostname in SHORT
        if not short:
            result['url']=url
            original=original or url
        try:
            req=Request(url,headers={'User-Agent':'Again/2.1 (public page metadata only)','Accept':'text/html'})
            with opener.open(req,timeout=12) as response:
                if short or response.headers.get_content_type()!='text/html':
                    return dict(result,reason='没有得到具体作品网页')
                work=site=='YouTube' or (site=='B站' and urlsplit(url).path.startswith('/video/'))
                parser=Head(site if work else None)
                parser.feed(read_head(response,parser.site))
                raw_title=' '.join(parser.title.split())[:240]
                title=' '.join((parser.meta.pop('og:title','') or raw_title).split())[:240]
                if raw_title and raw_title!=title:parser.meta['pageTitle']=raw_title
                if re.search(r'扫码登录|请登录|验证码|访问受限|安全验证|页面不存在|视频已下架|笔记不存在|无法观看|not found|unavailable|access denied|sign in|访问验证|出错啦',title+' '+raw_title,re.I):
                    return dict(result,reason='页面受限或不可用')
                if work:
                    if parser.state is None:return dict(result,reason=MISSING_STATE)
                    try:
                        if site=='YouTube':youtube_metadata(parser,url,result)
                        else:bili_metadata(parser,url,original,result)
                    except (KeyError,TypeError,ValueError,AttributeError,OverflowError,OSError):
                        return dict(result,reason='作品身份或日期字段缺失、格式无法核实')
                    return dict(result,status='仅读到公开元数据')
                if not title or re.fullmatch(r'(小红书|YouTube|哔哩哔哩|Bilibili|Just a moment[.]*|优酷|爱奇艺)',title,re.I):
                    return dict(result,reason='无作品标题，不能确认身份')
                return dict(result,status='读到页面标题',title=title,metadata=parser.meta)
        except MetadataGap as err:return dict(result,reason=str(err))
        except HTTPError as err:
            with err:
                if err.code in (301,302,303,307,308) and err.headers.get('Location'):
                    try:dest=redirect_target(url,err.headers['Location'],site)
                    except ValueError:return dict(result,reason='跳转离开指定作品范围，需检查登录或失效')
                    if dest==url:return dict(result,reason='清理分享参数后无法确认')
                    url=dest
                    continue
                return dict(result,reason='HTTP '+str(err.code))
        except Exception as err:return dict(result,reason=type(err).__name__)
    return dict(result,reason='跳转过多')

def inspect(raw):
    result=inspect_page(raw)
    if result.get('site')=='YouTube' and result.get('reason')==MISSING_STATE:
        # oEmbed exposes the public title and channel even for some JS-only pages.
        # Do not execute or save any player markup.
        try:
            link=result['url'].split('&t=')[0]
            url='https://www.youtube.com/oembed?'+urlencode({'url':link,'format':'json'})
            with build_opener(NoRedirect()).open(url,timeout=8) as response:
                if response.headers.get_content_type()!='application/json':return result
                meta=json.loads(response.read(32768))
                if meta.get('type')=='video' and meta.get('title') and meta.get('author_name'):
                    result['pageWarning']=result.pop('reason','未取得完整网页')
                    result.update(status='仅读到公开元数据',title=meta['title'][:240],
                                  metadata={'author':meta['author_name'][:160],'source':'YouTube oEmbed'})
        except Exception:pass
    return result

if __name__=='__main__':
    items=json.load(sys.stdin)
    if not isinstance(items,list) or not 1<=len(items)<=8:raise ValueError('一次核对 1 至 8 条指定链接')
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=3) as pool:
        print(json.dumps(list(pool.map(inspect,items)),ensure_ascii=False,indent=2))
