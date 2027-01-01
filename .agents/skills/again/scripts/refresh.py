"""Refresh predeclared metadata feeds only. No access to learning history."""
import datetime as dt
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from urllib.request import Request, urlopen
from html import unescape
import json, gzip, os, re, sys, tempfile
import xml.etree.ElementTree as ET
from collections import Counter,defaultdict
from itertools import zip_longest
from unicodedata import normalize as unicode_form

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent/'catalog'
FEEDS=json.loads((HERE/'subscriptions.json').read_text(encoding='utf-8'))
TODAY=dt.date.today()
PER_SECTION=120
PER_OUTLET=360
RULES={
    'promotion':r'^(广告|特卖|福利抽奖|优惠券|赠票|限时折扣|付费推广|sponsored(?: content)?\b|advertorial\b|partner content\b|coupon codes?\b)|\b(?:promo codes?|buy now and save|deals of the day|best deals on)\b|领券立减|转发抽奖|下单立减',
    'rolling':r'^(?:liveblog\b|en directo\b|en direct\s*[:|–-]|última hora\s*[:|–-]|live updates?\b|实时快讯|滚动更新|مباشر\s*[:|])|\b(?:war|elections?|politics|news|markets?|crisis|conflict|summit|updates?) live\s*[:|–-]|\blive updates?\s*[:|–-]',
    'digest':r'^(?:派?早报|每日快讯|今日简报|晚报|一周速览|招聘信息|活动报名)\s*[｜|:：]|^(?:(?:daily|morning|monday|tuesday|wednesday|thursday|friday|weekend) briefing|lit hub weekly|(?:news|jobs?) round[ -]?up|today.s headlines|this week in pictures)\s*[:|–-]|^lit hub daily\s*[:|–-]\s*(?:[a-z]{3,9}\.?\s+\d{1,2}\b|\d{1,4}[-/.\s]\d{1,2}\b)',
    'utility':r'^(?:404\b|access denied|page not found|just a moment|subscribe now|sign in to continue|untitled$|今日运势|星座运势|horoscope\b|daily crossword|the big .{0,32} quiz of \d{4}|quiz\s*[:|])'
}
NOISE=[(k,re.compile(v,re.I)) for k,v in RULES.items()]
def navigation(url,title):
    # "Archives" may be a real album title. Only reject unambiguous navigation.
    u=urlsplit(url)
    path=u.path.strip('/').casefold()
    if re.fullmatch(r'(?:skip to (?:main )?content|back to top|view all (?:articles|posts)|next page|previous page|返回顶部|查看全部文章|下一页|上一页)',title,re.I):
        return True
    if u.query:return False
    return not path or bool(re.fullmatch(r'(?:index\.html?|sitemap(?:\.xml)?|(?:rss|feed)(?:\.xml)?|subscribe|login|sign-in|page/\d+|(?:category|tag|author|search)/[^/]+(?:/page/\d+)?)',path))
def family(url):
    h=urlsplit(url).hostname.removeprefix('www.')
    if h.startswith('pv-magazine'):return 'pv-magazine'
    if h in ('supplychaindive.com','manufacturingdive.com'):return 'industry-dive'
    for root in ('globalvoices.org','nasa.gov','bbc.com','bbc.co.uk'):
        if h==root or h.endswith('.'+root):return 'bbc' if root.startswith('bbc.') else root
    return 'fmm' if h in ('rfi.fr','france24.com') else h

def screen(rows):
    rejected=Counter()
    by_source=defaultdict(lambda:defaultdict(list))
    seen=set()
    allowed={x[1]:family(x[2]) for x in FEEDS}
    for row in sorted(rows,key=lambda x:(x[3][:10],x[4]),reverse=True):
        _,group,title,detail,url=row
        if group not in allowed:
            rejected['retired']+=1;continue
        clean=unicode_form('NFKC',title).strip()
        reason=next((k for k,p in NOISE if p.search(clean)),None)
        if not reason and navigation(url,clean):reason='navigation'
        if reason:
            rejected[reason]+=1;continue
        topic=''.join(c for c in clean.casefold() if c.isalnum())
        if not topic or topic in seen:
            rejected['duplicate']+=1;continue
        seen.add(topic)
        by_source[allowed[group]][group].append(row)
    # Keep a recent core and spread the rest across older months. Distribute
    # the publisher budget evenly over active languages and sections.
    kept=[]
    for channels in by_source.values():
        queues=[]
        for _,items in sorted(channels.items()):
            if len(items)>PER_SECTION:
                months=defaultdict(list)
                for x in items[80:]:months[x[3][:7]].append(x)
                older=[x for group in zip_longest(*months.values()) for x in group if x]
                rejected['sectionLimit']+=len(items)-PER_SECTION
                items=items[:80]+older[:PER_SECTION-80]
            queues.append(items)
        balanced=[x for group in zip_longest(*queues) for x in group if x]
        if len(balanced)>PER_OUTLET:rejected['publisherLimit']+=len(balanced)-PER_OUTLET
        kept.extend(balanced[:PER_OUTLET])
    return kept,dict(input=len(rows),kept=len(kept),removed=dict(rejected),perSection=PER_SECTION,perPublisher=PER_OUTLET)
def day(value):
    value=re.sub(r"\s*([TZ])\s*",r"\1",value.strip()) if re.match(r"^\s*\d{4}-",value) else value.strip()
    try:stamp=parsedate_to_datetime(value)
    except Exception:
        try:stamp=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        except Exception:return None
    if stamp.tzinfo:
        stamp=stamp.astimezone()
    elif stamp.date()>TODAY:
        return None
    return stamp.date() if stamp.date()<=TODAY else None

def normalize(value):
    url=urlsplit(value.strip())
    if url.scheme=='http' and url.netloc=='www.ruanyifeng.com':url=url._replace(scheme='https')
    if url.scheme!='https' or not url.hostname or url.username or url.password:return ''
    keep=[(k,v) for k,v in parse_qsl(url.query) if not k.lower().startswith(('utm_','fbclid','gclid','guccounter'))]
    return urlunsplit(('https',url.netloc,url.path,urlencode(keep),''))
DC_DATE='{http://purl.org/dc/elements/1.1/}date'
DC_LABEL=' · RSS dc:date 标注日，需核原文首发'
def extract(body,is_json,*,with_basis=False):
    if is_json:
        for item in json.loads(body):
            # WordPress "modified" does not identify an original publication.
            if not item.get('date'):continue
            record=(item['title']['rendered'],item['link'],item['date'])
            yield record+('',) if with_basis else record
    else:
        if b'<!ENTITY' in body.upper():raise ValueError('XML entities not accepted')
        root=ET.fromstring(body)
        for item in root.findall('.//{*}item') or root.findall('.//{*}entry'):
            a=next((e for e in item.findall('{*}link') if e.get('rel','alternate')=='alternate'),None)
            if a is None:continue
            # Atom updated can refer to a correction, a new link or a metadata edit.
            # Only RSS items may fall back to the publisher's Dublin Core date.
            atom=item.tag.rsplit('}',1)[-1]=='entry'
            tags=('published','issued') if atom else ('pubDate','published','issued','publicationDate')
            stamp=next((v for tag in tags if (v:=item.findtext('{*}'+tag))),None)
            basis=''
            if not stamp and not atom:
                stamp=item.findtext(DC_DATE)
                basis=DC_LABEL
            if stamp:
                record=(item.findtext('{*}title') or '',a.get('href') or a.text or '',stamp)
                yield record+(basis,) if with_basis else record
def pull(feed):
    field,group,url=feed[:3]
    try:
        req=Request(url,headers={'User-Agent':'Again/2.0 (private offline reading index; metadata only)'})
        with urlopen(req,timeout=30 if '/wp-json/' in url else 16) as r:
            if not r.url.startswith('https://'):raise ValueError('unexpected redirect')
            blob=r.read(5_000_001)
        if len(blob)>5_000_000:raise ValueError('feed too large')
        rows=[]
        for title,link,stamp,basis in extract(blob,'/wp-json/' in url,with_basis=True):
            date=day(stamp)
            title=' '.join(re.sub('<[^>]*>',' ',unescape(title)).split())
            link=normalize(link)
            if not date or not link or not 3<=len(title)<=280:continue
            if (TODAY-date).days>365:continue
            rows.append([field,group,title,date.isoformat()+' · '+urlsplit(link).hostname+basis,link])
        return url,rows,None if rows else 'no dated records in the past year'
    except Exception as exc:return url,[],type(exc).__name__+' '+str(exc)[:90]

def read(name):
    f=ROOT/(name+'.json.gz')
    return json.loads(gzip.decompress(f.read_bytes())) if f.exists() else {'rows':[]}
def prepare(name,previous,results):
    voices=name=='voices'
    entries=[r for r in results if ('/wp-json/' in r[0])==voices]
    success=[url for url,rows,err in entries if rows]
    fresh=[r for url,rows,err in entries for r in rows]
    failures={url:err for url,rows,err in entries if err}
    if len(success)<len(entries)*.55 or not fresh:
        raise ValueError('Too few sources returned usable records for '+name+': '+str(failures)[:950])
    # A full refresh may expire old entries. A failed refresh never discards the prior snapshot.
    combined={};before=set();incoming=set()
    # Keep the earliest known day per URL, even when two different feeds
    # report it. Revisions can change the title but cannot renew the date.
    for i,r in enumerate(previous['rows']+fresh):
        try:published=dt.date.fromisoformat(r[3][:10])
        except ValueError:continue
        if published>TODAY or not (address:=normalize(r[4])):continue
        (before if i<len(previous['rows']) else incoming).add(address)
        earlier=combined.get(address)
        detail=earlier[3] if earlier and earlier[3][:10]<r[3][:10] else r[3]
        combined[address]=[*r[:3],detail,address]
    cutoff=(TODAY-dt.timedelta(days=365)).isoformat()
    retained,report=screen([r for r in combined.values() if r[3][:10]>=cutoff])
    if not retained or not any(r[-1] in incoming for r in retained):raise ValueError('No usable fresh records')
    return dict(provider=previous.get('provider',name),asOf=TODAY.isoformat(),origins=success,failed=list(failures),
                issues=failures,added=sum(r[-1] not in before for r in retained),screen=report,rows=retained)
def refresh(force=False,only=None):
    ROOT.mkdir(exist_ok=True)
    names=[only] if only else ['voices','periodicals']
    old={name:read(name) for name in names}
    if not force and all(x.get('asOf')==TODAY.isoformat() for x in old.values()):
        print('Snapshot already current');return
    wanted=[x for x in FEEDS if ('voices' if '/wp-json/' in x[2] else 'periodicals') in names]
    with ThreadPoolExecutor(max_workers=7) as ex:
        results=list(ex.map(pull,wanted))
        retry=[i for i,(_,_,error) in enumerate(results) if error and ('timed out' in error or 'Timeout' in error)]
        for i,answer in zip(retry,ex.map(pull,[wanted[i] for i in retry])):results[i]=answer
    prepared={k:prepare(k,old[k],results) for k in names}
    latest=[r for d in prepared.values() for r in d['rows'] if 0<=(TODAY-dt.date.fromisoformat(r[3][:10])).days<7]
    if not only and len(latest)<10:raise ValueError('Insufficient current material, existing snapshot retained')
    staged=[]
    try:
        for name,data in prepared.items():
            buf=gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
            with tempfile.NamedTemporaryFile(dir=ROOT,prefix='.pending-',delete=False) as f:
                staged.append((Path(f.name),ROOT/(name+'.json.gz')))
                f.write(buf)
            if json.loads(gzip.decompress(staged[-1][0].read_bytes()))!=data:raise ValueError('snapshot round-trip failed')
        for source,destination in staged:os.replace(source,destination)
    finally:
        for tmp,_ in staged:tmp.unlink(missing_ok=True)
    for name,d in prepared.items():
        print(name,'date',d['asOf'],'records',len(d['rows']),'new',d['added'],'sources',len(d['origins']),'skipped',d['issues'])
if __name__=='__main__':refresh('--force' in sys.argv)
