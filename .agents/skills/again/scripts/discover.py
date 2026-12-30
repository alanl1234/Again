"""Refresh public channel directories only. Never store posts, rankings or study records."""
from pathlib import Path
from urllib.request import Request, urlopen
from concurrent.futures import ThreadPoolExecutor
from xml.etree import ElementTree as ET
from datetime import date
import io, csv, json, re, gzip, os, tempfile, hashlib

ROOT=Path(__file__).resolve().parent.parent/'creators'
OUT=ROOT/'leads.json.gz'
TODAY=date.today().isoformat()
# Public channels are discovery routes. Never fetch an individual post here.
LISTS=[
 ('BestBlogs · B站','ginobefun/BestBlogs','opml/bestblogs_bilibili_opml_all.opml',50),
 ('BestBlogs · YouTube','ginobefun/BestBlogs','opml/bestblogs_youtube_opml_all.opml',100),
 ('Chinese Immersion Library · CC0','krmanik/chinese-immersion-library','README.md',15),
 ('Kagi Small Web · MIT','kagisearch/smallweb','smallyt.txt',80),
 ('Open History Map · CC BY 4.0','openhistorymap/creators','data/influencers.csv',12)
]
def fetch(repo,path):
    req=Request('https://raw.githubusercontent.com/'+repo+'/main/'+path,headers={'User-Agent':'Again/1.0 (public directory metadata only)'})
    with urlopen(req,timeout=14) as r:
        if not r.url.startswith('https://raw.githubusercontent.com/'):raise ValueError('unexpected redirect')
        b=r.read(2_000_001)
        if len(b)>2_000_000:raise ValueError('directory exceeds size limit')
        return b.decode('utf-8-sig')
def yt(s):
    m=re.search(r'(?:channel_id=|/youtube/channel/)(UC[A-Za-z0-9_-]{22})(?:$|[&\s#])',s)
    return m[1] if m else None
def collect(spec):
    name,repo,path,minrows=spec
    via='https://github.com/'+repo+'/blob/main/'+path
    rows={}
    def emit(site,uid,category,label='',lang=None):
        if not uid:return
        if site=='B站' and not re.fullmatch(r'[1-9]\d{1,19}',uid):return
        if site=='YouTube' and not re.fullmatch(r'UC[\w-]{22}',uid,re.ASCII):return
        k=(site,uid)
        entry=dict(platform=site,account=uid,category=category[:60],via=via,
                   profile=('https://space.bilibili.com/' if site=='B站' else 'https://www.youtube.com/channel/')+uid)
        if label and not re.search('https?:|token=',label,re.I):entry['hint']=' '.join(label.split())[:125]
        if lang:entry['langHint']=lang
        rows.setdefault(k,entry)
    try:
        s=fetch(repo,path)
        if path.endswith('opml'):
            if re.search(r'<!DOCTYPE|<!ENTITY',s,re.I):raise ValueError('invalid OPML')
            for group in ET.fromstring(s).findall('body/outline'):
                category=group.get('text','').split('/')[0].strip()
                for x in group.findall('outline'):
                    feed=x.get('xmlUrl','')
                    uid=re.search(r'/bilibili/user/video/(\d+)',feed)
                    if uid:emit('B站',uid[1],category,x.get('text'))
                    else:emit('YouTube',yt(feed),category,x.get('text'))
        elif path=='README.md':
            label='中文创作'
            for ln in s.splitlines():
                if ln.startswith('### '):label=ln[4:].strip()
                m=re.search(r'\[([^\]]+)\]\(https://space\.bilibili\.com/(\d+)',ln)
                if m:emit('B站',m[2],label,m[1])
        elif path=='smallyt.txt':
            for ln in s.splitlines():
                emit('YouTube',yt(ln.split('#')[0].strip()),'独立小频道')
        else:
            for a in csv.DictReader(io.StringIO(s)):
                emit('YouTube',a['youtube_channel_id'],'历史与考古',a['name'],a['language'])
        if len(rows)<minrows:raise ValueError('too few records')
        return dict(name=name,via=via,updated=TODAY,seen=len(rows),revision=hashlib.sha256(s.encode()).hexdigest()[:16]),list(rows.values())
    except Exception as e:
        return dict(name=name,via=via,error=type(e).__name__),[]
def run():
    previous=json.loads(gzip.decompress(OUT.read_bytes())) if OUT.exists() else {'sources':[],'rows':[]}
    pool={};sources=[];success=0
    with ThreadPoolExecutor(3) as ex:
        for info,items in ex.map(collect,LISTS):
            if items:success+=1
            else:
                via=info['via']
                old=next((x for x in previous['sources'] if x['via']==via),{})
                info={**old,**info}
                items=[{**r,'via':via} for r in previous['rows'] if via==r['via'] or via in r.get('also',[])]
            sources.append(info)
            for raw in items[:500]:
                row={k:v for k,v in raw.items() if k in ('platform','account','profile','via','category','langHint','hint')}
                if 'url' in raw:row.pop('hint',None)
                k=(row['platform'],row['account'])
                if k not in pool:pool[k]=row
                else:
                    old=pool[k]
                    if old['via']!=row['via']:old.setdefault('also',[]).append(row['via'])
                    for field in ('langHint','hint'):
                        if field in row:old.setdefault(field,row[field])
    if not success:raise SystemExit('所有渠道目录都不可用，保留上次快照')
    if any(x.get('error') and not x.get('updated') for x in sources):
        raise SystemExit('新渠道目录未取到，保留原有目录')
    result=dict(updated=TODAY,sources=sources,rows=list(pool.values()))
    ROOT.mkdir(exist_ok=True)
    data=gzip.compress(json.dumps(result,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
    assert json.loads(gzip.decompress(data))==result
    with tempfile.NamedTemporaryFile(dir=ROOT,delete=False) as f:
        tmp=Path(f.name)
        f.write(data)
    try:os.replace(tmp,OUT)
    finally:tmp.unlink(missing_ok=True)
    print(json.dumps(dict(channels=len(pool),sources=sources),ensure_ascii=False))
if __name__=='__main__':run()
