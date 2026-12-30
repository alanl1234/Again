"""Build offline subject indexes. Never called by a draw. Requires Python 3 and lxml."""
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import unquote,quote,urljoin,urlparse
from lxml import html
from collections import defaultdict,Counter
from datetime import date
from time import sleep
import re,io,json,csv,gzip,sys,os
from html import unescape
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parent.parent/'catalog'
ROOT.mkdir(exist_ok=True)
def fetch(url):
    for i in range(3):
        try:
            req=Request(url,headers={'User-Agent':'Again/1.0 (private offline subject index; metadata only; https://www.mediawiki.org/wiki/API:Etiquette)'})
            with urlopen(req,timeout=65) as f:return f.read()
        except Exception as ex:
            if i==2 or getattr(ex,'code',0) in (403,404):raise
            sleep(2**(i+1))
def obj(url):return json.loads(fetch(url))
def tidy(t):return re.sub(r'\s+',' ',str(t or '')).strip()
def clean(t):return tidy(re.sub(r'<[^<>]*>','',unescape(t or '')))
class Index:
    def __init__(self,name,source):
        self.path=ROOT/(name+'.json.gz')
        self.rows={};self.origins=[];self.source=source;self.failed=[]
    def add(self,domain,group,title,info,url):
        title=tidy(title)
        if not title or len(title)>225 or not url.startswith('https://'):return
        self.rows.setdefault(url,[domain,tidy(group),title,tidy(info)[:230],url])
    def ingest(self,urls,parse):
        for url in urls:
            n=len(self.rows)
            try:
                parse(url)
                self.origins.append(url)
            except Exception as ex:
                self.failed.append(url);print('skip',url,str(ex)[:90],flush=True)
            sleep(0.28)
    def save(self,minimum):
        n=len(self.rows)
        if n<minimum:raise ValueError(f'{self.path.name} only {n} usable subjects')
        if self.path.exists():
            prior=json.loads(gzip.decompress(self.path.read_bytes()))
            if len(prior['rows'])*.88>n:raise ValueError('Previous index retained: unexpected drop '+self.path.name)
        data=dict(provider=self.source,asOf=str(date.today()),origins=self.origins,failed=self.failed,rows=list(self.rows.values()))
        tmp=self.path.with_suffix('.incoming')
        tmp.write_bytes(gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=7,mtime=0))
        os.replace(tmp,self.path)
        print(self.path.name,n,dict(Counter(r[0] for r in self.rows.values())),flush=True)

def wikiurl(name,lang='en'):
    return 'https://'+lang+'.wikipedia.org/wiki/'+quote(name.replace(' ','_'),safe="(),:_/-.'")
def anchor(a):
    href=a.get('href') or ''
    if '/wiki/' not in href or 'redlink=1' in href or '#' in href:return ''
    slug=unquote(href.split('/wiki/')[-1]).replace('_',' ')
    if re.match(r'^(?:Wikipedia|File|Portal|Category|Help|Talk|Template|Special|List of |Lists of |Image|Draft|User|Module|Timeline of |Outline of |分類|文件|模板|帮助|ノート|ファイル|カテゴリ)[: ]?',slug,re.I):return ''
    return slug
def vital():
    index=Index('world','Wikipedia · Vital articles L5')
    paths={
       'Arts/Audiovisual_arts':'视觉艺术','Arts/Narrative_arts':'文学与戏剧','People/Artists,_musicians,_and_composers':'视觉艺术',
       'People/Entertainers,_directors,_producers,_and_screenwriters':'影视与表演','People/Writers_and_journalists':'文学与戏剧',
       'People/Philosophers,_historians,_political_and_social_scientists':'思想与宗教',
       'People/Military_personnel,_revolutionaries,_and_activists':'历史','People/Politicians_and_leaders':'政治与制度',
       'People/Religious_figures':'思想与宗教','People/Scientists,_inventors,_and_mathematicians':'科学与数学',
       'People/Sports_figures':'日常与体育','People/Miscellaneous':'社会与人类学','History':'历史',
       'Geography/Cities':'城市与地理','Geography/Physical':'城市与地理','Geography/Regions_and_countries':'城市与地理',
       'Geography/Technical':'城市与地理','Everyday_life':'日常与体育','Everyday_life/Sports,_games_and_recreation':'日常与体育',
       'Philosophy_and_religion':'思想与宗教','Society_and_social_sciences/Politics_and_economics':'政治与制度',
       'Society_and_social_sciences/Culture':'社会与人类学','Society_and_social_sciences/Social_studies':'社会与人类学',
       'Biology_and_health_sciences/Animals':'生命与自然','Biology_and_health_sciences/Biology':'生命与自然',
       'Biology_and_health_sciences/Health':'生命与自然','Biology_and_health_sciences/Plants':'生命与自然',
       'Mathematics':'科学与数学','Technology':'工程与技术','Technology/Agriculture':'工程与技术',
       'Technology/Computing_and_communication':'计算与传播','Technology/Transportation':'工程与技术',
       'Technology/Optical,_navigation_and_astronomical':'工程与技术',
       **{'Physical_sciences/'+s:'科学与数学' for s in ['Astronomy','Chemistry','Earth_science','Physics','Basics_and_measurement']}}
    urls={wikiurl('Wikipedia:Vital_articles/Level_5/'+k):k for k in paths}
    def parse(url):
        path=urls[url];base=paths[path]
        root=html.fromstring(fetch(url)).xpath('//*[@id="mw-content-text"]')[0]
        heads=['']*4
        for node in root.xpath('.//h2|.//h3|.//h4|.//h5|.//ol//li'):
            if node.tag!='li':
                n=int(node.tag[1])-2
                heads[n:]=[tidy(re.sub(r'\[edit\]|\[\d+\]','',node.text_content()))]+['']*(3-n)
                continue
            titles=[anchor(a) for a in node.xpath('.//a[@href]') if not a.xpath('.//img')]
            name=next((t for t in titles if t),'')
            if not name:continue
            field=base; detail=' / '.join(h for h in heads if h)
            if base in ('视觉艺术','影视与表演','文学与戏剧','日常与体育','社会与人类学'):
                if re.search(r'music|compos|jazz|song|singer|opera\b|rapper',detail,re.I):field='音乐'
                elif re.search(r'video gam|computer gam|gaming|electronic gam',detail,re.I):field='游戏与互动'
                elif re.search(r'cinema|film|televis|animation|performing art|dance|theatre',detail,re.I):field='影视与表演'
                elif re.search(r'architect|fashion|clothing|design',detail,re.I):field='设计与建筑'
            if base in ('政治与制度','社会与人类学') and re.search('econom|finance|business|trade|banking|industr|money|commerce',detail,re.I):field='经济与商业'
            group=next((h for h in heads[1:] if h),heads[0]) or base
            index.add(field,group,name,detail,wikiurl(name))
    index.ingest(urls,parse)
    index.save(24000)

def museum():
    idx=Index('moma','The Museum of Modern Art · Collection (CC0 metadata)')
    url='https://media.githubusercontent.com/media/MuseumofModernArt/collection/main/Artworks.csv'
    idx.origins=[url]
    rows=csv.DictReader(io.TextIOWrapper(io.BytesIO(fetch(url)),encoding='utf-8-sig'))
    seen=set()
    for x in rows:
        title,by=tidy(x['Title']),tidy(x['Artist'])
        typ=x['Classification']
        if not x['URL'] or not by or not typ or len(by)>165 or not title or re.match(r'^(untitled|unknown|illustration \d+|plate [0-9]|no title|page \d+|cover from |page from |text page|title page|frontispiece|colophon)',title,re.I):continue
        token=(by.casefold(),title.casefold())
        if token in seen:continue
        seen.add(token)
        field='视觉艺术'
        if re.search('Architect|Design|Textile|Graphic|Furniture|Poster|Typography|Industrial|Object|Typeface',typ,re.I):field='设计与建筑'
        elif typ in ['Film','Video','Performance']:field='影视与表演'
        elif 'Video Game' in typ:field='游戏与互动'
        idx.add(field,typ,title,' · '.join(filter(None,[by,x['Date'],x['Medium']])),x['URL'].replace('http://','https://'))
    idx.save(20000)

def unesco():
    idx=Index('unesco','UNESCO · Dive into Intangible Cultural Heritage')
    url='https://ich.unesco.org/dive/data/graph_en.json'
    idx.origins=[url]; d=obj(url);regions=defaultdict(list)
    for r in d['edges']:
        if r['object'].startswith('country_'):regions[r['subject']].append(d['nodes'][r['object']]['label'])
    for k,x in d['nodes'].items():
        if x['type']!='element':continue
        m=x['meta']; name=x['label']
        part='风俗与社区'
        for pattern,g in [('music|singing|song|chant|choir|drum|instrument','声音与音乐'),('weav|embroid|craft|lacquer|ceramic|pottery|calligraph|textile|painting|carv','工艺与书写'),('theatre|dance|opera|puppet|drama','戏剧与舞蹈'),('bread|food|cook|coffee|wine|tea |culinary|cuisine','食物与饮品')]:
            if re.search(pattern,name,re.I):part=g;break
        idx.add('世界文化与手艺',part,name,', '.join(regions[k])+' · '+str(m.get('year','')),m['link'])
    idx.save(550)

def nobel():
    idx=Index('nobel','Nobel Prize · Nobel Prize API 2.1')
    url='https://api.nobelprize.org/2.1/nobelPrizes?limit=1000'
    idx.origins=[url]
    for award in obj(url)['nobelPrizes']:
        if not award.get('laureates'):continue
        year=award['awardYear'];cat=award['category']['en']
        label={'Physics':'physics','Chemistry':'chemistry','Physiology or Medicine':'medicine','Peace':'peace','Literature':'literature','Economic Sciences':'economic-sciences'}.get(cat)
        if not label:continue
        names=[(x.get('knownName') or x.get('orgName') or x.get('fullName') or {}).get('en','') for x in award['laureates']]
        field={'peace':'政治与制度','economic-sciences':'经济与商业','literature':'文学与戏剧','medicine':'生命与自然'}.get(label,'科学与数学')
        idx.add(field,'诺贝尔奖 · '+cat,year+' · '+', '.join(names),cat,'https://www.nobelprize.org/prizes/'+label+'/'+year+'/summary/')
    idx.save(510)

def sep_label(a):
    # Section headings belong to the topic, not to the author list after it.
    parts=[]
    for li in a.xpath('ancestor::li')[:-1]:
        name=tidy(li.text)
        if not name:
            head=li.xpath('./a[1]|./strong[1]')
            if head:name=tidy(head[0].text_content())
        if name:parts.append(name.rstrip(' :'))
    parts.append(tidy(a.text_content()))
    return ' · '.join(dict.fromkeys(parts))

def editorial():
    idx=Index('research','Stanford Encyclopedia of Philosophy · Our World in Data · IGF')
    urls=['https://plato.stanford.edu/contents.html','https://ourworldindata.org/sitemap.xml','https://igf.com/finalists-and-winners/']+['https://igf.com/archive-'+str(y)+'/' for y in range(2025,2015,-1)]
    def parse(url):
        if 'sitemap' in url:
            for path in re.findall(rb'<loc>(https://ourworldindata.org/data-insights/[^<]+)</loc>',fetch(url)):
                link=path.decode(); handle=unquote(link.split('/')[-1]).replace('-',' ')
                idx.add('社会与人类学','世界数据',handle,'Our World in Data · URL 索引词，核对原文统计口径',link)
            return
        r=html.fromstring(fetch(url))
        if 'stanford' in url:
            for a in r.xpath('//a[starts-with(@href,"entries/")]'):
                ref=a.get('href')
                if '#' not in ref and ref.endswith('/'):idx.add('思想与宗教','哲学专论',sep_label(a),'Stanford Encyclopedia of Philosophy',urljoin(url,ref))
        elif 'igf.com' in url:
            for a in r.xpath('//a[starts-with(@href,"/entry/")]'):
                idx.add('游戏与互动','独立游戏节',a.text_content(),'Independent Games Festival',urljoin(url,a.get('href')))
    idx.ingest(urls,parse);idx.save(1850)

def industry():
    idx=Index('industry','UN Statistics Division · ISIC Rev.4 · industry definitions')
    link='https://unstats.un.org/unsd/classifications/Econ/Download/In%20Text/ISIC_Rev_4_english_structure.Txt'
    raw=fetch(link)
    try:source=raw.decode('utf-8-sig')
    except UnicodeDecodeError:source=raw.decode('cp1252')
    section=parent=''
    for item in csv.reader(io.StringIO(source)):
        if len(item)<2:continue
        code,name=item[0].strip(),tidy(item[1])
        if re.fullmatch('[A-U]',code):section=name
        if re.fullmatch(r'\d\d',code):parent=name
        if not re.fullmatch(r'\d{4}',code) or not section or not parent:continue
        if re.search(r'\bn\.e\.c\.|undifferentiated|not elsewhere classified',name,re.I):continue
        url='https://unstats.un.org/unsd/econstats/classifications/econ/detail/EN/27/'+code
        idx.add('经济与商业','行业研究 · '+parent,name,'ISIC Rev.4 '+code+' · '+section+' · 行业范围，另核地区口径、技术路线与年份',url)
    idx.origins=[link]
    idx.save(320)

def wals():
    idx=Index('wals','The World Atlas of Language Structures Online · Matthew S. Dryer & Martin Haspelmath (eds.), 2013, Max Planck Institute for Evolutionary Anthropology · https://wals.info/ · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · CLDF feature and chapter metadata joined and regrouped by Again')
    base='https://raw.githubusercontent.com/cldf-datasets/wals/master/cldf/'
    def records(file):
        url=base+file
        data=fetch(url).decode('utf-8-sig')
        idx.origins.append(url)
        return csv.DictReader(io.StringIO(data))
    authors={r['ID']:tidy(r['Contributor']) for r in records('chapters.csv')}
    for row in records('parameters.csv'):
        code,chapter=row['ID'],row['Chapter_ID']
        if not re.fullmatch(r'\d+[A-Z]',code) or not re.fullmatch(r'\d+',chapter) or not authors.get(chapter):
            raise ValueError('Invalid WALS feature or missing contributor: '+code)
        detail=f'WALS {code} · https://wals.info/chapter/{chapter} · {authors[chapter]} · 各特征语种样本不同，核对原章与个别语法资料'
        idx.add('社会与人类学','语言结构与比较',row['Name'],detail,'https://wals.info/feature/'+code)
    idx.save(180)

def everyday():
    idx=Index('everyday','Exploratorium · Science Snacks · URL index')
    home='https://www.exploratorium.edu/sitemap.xml'
    maps=re.findall(rb'<loc>https?://www\.exploratorium\.edu/sitemap\.xml\?page=(\d+)</loc>',fetch(home))
    idx.origins=[home]
    skip={'about','video','search','special-collections','resources','videos','all','collections','index','contact','faq','ngss'}
    for num in maps[:8]:
        address=home+'?page='+num.decode('ascii')
        data=fetch(address)
        for path in re.findall(rb'<loc>https?://www\.exploratorium\.edu/snacks/([a-z0-9-]+)</loc>',data):
            slug=path.decode('ascii')
            if slug in skip or slug.startswith(('collection-','snacks-','ngss-')):continue
            idx.add('科学与数学','生活科学与实验现象',slug.replace('-',' '),'Exploratorium · URL 索引词，先查文章标题和现象，用于解释原理','https://www.exploratorium.edu/snacks/'+slug)
        idx.origins.append(address)
    idx.save(180)

def now():
    from refresh import refresh
    refresh(True,'voices')

ANNECY='Annecy International Animation Film Festival'
def annecy_details(links):
    """Classify only by the linked competition table. Country summaries alone do not identify a format."""
    sections={
        'Feature_films_in_competition':'长片竞赛',
        'Feature_films_contrechamp_in_competition':'Contrechamp 长片竞赛',
        'Annecy_Crystal_short_films':'短片竞赛',
        'Films_produced_for_television':'电视动画'
    }
    matches=defaultdict(set)
    for link in links:
        title=anchor(link)
        if not title:continue
        kinds=matches[wikiurl(title)]
        heading=link.xpath('ancestor::table[1]/preceding::*[self::h2 or self::h3][1]')
        if heading:
            for section in heading[0].xpath('./@id | ./span/@id'):
                if section in sections:kinds.add(sections[section])
    return {url:ANNECY+' · '+(next(iter(kinds)) if len(kinds)==1 else '类型待核')
            for url,kinds in matches.items()}

def focus():
    idx=Index('arts','Wikipedia · Arts lists and award indexes')
    urls={}
    def directory(domain,sub,names,mode='cat',lang='en'):
        for name in names.split('|'):
            if mode=='cat':name={'en':'Category:','zh':'Category:','ja':'Category:'}[lang]+name
            urls[wikiurl(name,lang)]=(domain,sub,mode,lang)
    directory('音乐','氛围与当代古典','Ambient musicians|Postminimalist composers|Minimalist composers|Ambient albums|Ambient music|Icelandic classical composers|Estonian classical composers')
    directory('音乐','古典与管弦乐','Compositions by Sergei Rachmaninoff|Compositions by Maurice Ravel|Compositions by Dmitri Shostakovich|Compositions by Claude Debussy|Works by Max Richter|Classical crossover albums|Choral music|Contemporary classical music')
    directory('音乐','独立唱作与流行','Lana Del Rey albums|Sufjan Stevens albums|Art pop musicians|Chamber pop musicians|Dream pop musical groups|Baroque pop musicians|Chamber pop albums')
    directory('音乐','爵士与节奏布鲁斯','Neo soul singers|Alternative R&B musicians|Contemporary R&B albums|Vocal jazz albums')
    directory('音乐','影视和游戏配乐','Video game composers|Film score composers|Video game soundtracks|Animated film soundtracks')
    directory('音乐','来自各地的声音','African popular music|Music of the African diaspora|Asian musical instruments|Folk music by country|Indian classical music|Latin American styles of music|Arabic musical instruments|African musical instruments')
    directory('音乐','华语音乐','林憶蓮音樂專輯|鄧麗君音樂專輯|台灣獨立樂團|香港創作歌手|臺灣創作歌手|華語流行音樂歌手','cat','zh')
    directory('音乐','日本音乐','日本のシンガーソングライター|日本の映画音楽の作曲家|日本のゲーム音楽の作曲家','cat','ja')
    directory('音乐','唱片与制作','Grammy Award for Best Alternative Music Album|Grammy Award for Best Progressive R&B Album|Grammy Award for Best New Age, Ambient or Chant Album|Grammy Award for Best Global Music Album|Grammy Award for Best Contemporary Instrumental Album|Golden Melody Award for Best Mandarin Album|Mercury Prize','table')
    directory('音乐','音乐剧','Tony Award for Best Musical|Laurence Olivier Award for Best New Musical','table')
    directory('影视与表演','电影与动画','Palme d\'Or|Golden Lion|Golden Bear|Annecy International Animation Film Festival|Academy Award for Best Animated Feature|Academy Award for Best Documentary Feature Film','table')
    directory('影视与表演','民族志与实验影像','Avant-garde and experimental films|Experimental filmmakers|Chinese documentary films|Japanese animated feature films')
    directory('游戏与互动','独立叙事与视觉小说','Visual novels|Art games|Interactive fiction|Walking simulators|Otome games|Interactive fictions|Indie games')
    directory('游戏与互动','游戏创作','Independent Games Festival','table')
    directory('设计与建筑','书写与文字设计','Chinese calligraphers|English typographers and type designers|Typography|East Asian calligraphy|Calligraphy|Japanese calligraphers|Japanese typographers and type designers')
    directory('设计与建筑','时装与服饰文化','Fashion aesthetics|History of fashion|Street fashion|Lolita fashion|History of clothing|Fashion photography')
    directory('文学与戏剧','文学与亚文化','Fan fiction|Fandom|Graphic novels|Webcomics|Magical realism|Fan conventions')
    def parse(url):
        domain,sub,mode,lang=urls[url]
        root=html.fromstring(fetch(url))
        xpath='//*[@id="mw-pages"]//li/a[@href]' if mode=='cat' else '//table[contains(@class,"wikitable")]//tr/td//i//a[@href]|//table[contains(@class,"wikitable")]//tr/td//a[i]'
        links=root.xpath(xpath)
        source=unquote(url.split('/wiki/')[-1]).replace('_',' ')
        formats=annecy_details(links) if source==ANNECY else {}
        for a in links:
            title=anchor(a)
            if re.match(r"^(利用者|使用者|用戶|用户|草稿|下書き|維基百科|维基百科|ファイル|模板|维基专题)[:：]",title):continue
            if not title or re.search('Festival$|Awards?$|^[0-9]+(年)?$',title,re.I):continue
            work=wikiurl(title,lang)
            idx.add(domain,sub,title,formats.get(work,source),work)
    idx.ingest(urls,parse)
    for tag,domain,names in [
        ('影视音乐与跨界','音乐','Anime music|City pop|Music of Studio Ghibli|Shibuya-kei|Kayōkyoku|Sophisti-pop|Ambient pop|Electroacoustic music|Minimal music|Modern classical music|Max Richter|Ólafur Arnalds|Eric Coates|Sufjan Stevens|Sandy Lam|Teresa Teng|Ryuichi Sakamoto|Akira Yamaoka|Yoko Kanno|Joe Hisaishi'),
        ('叙事游戏与动画','游戏与互动','The Red Strings Club|Gris|The Cosmic Wheel Sisterhood|Steins;Gate|Kentucky Route Zero|Night in the Woods|Florence (video game)|Rusty Lake|VA-11 Hall-A|A Short Hike|Katawa Shoujo|Chants of Sennaar|Pentiment (video game)'),
        ('民族志与影像','影视与表演','Ethnographic film|Visual anthropology|Cinéma vérité|Direct cinema|Jean Rouch|Trinh T. Minh-ha|The Gleaners and I|Agnès Varda|Chantal Akerman|Wang Bing (director)|The Act of Killing|Pedro Costa|Chris Marker|Sensory Ethnography Lab'),
        ('字体与服装','设计与建筑','Chinese script styles|East Asian typography|Japanese street fashion|History of Chinese clothing|Cursive script (East Asia)|Kūfic|Nastaliq|Art Nouveau|Chinese calligraphy|Letterpress printing|Movable type|Typeface|Ikat|Batik')]:
        query='https://en.wikipedia.org/w/api.php?'+__import__('urllib.parse',fromlist=['urlencode']).urlencode(dict(action='query',format='json',formatversion=2,titles=names,redirects=1,prop='pageprops',ppprop='disambiguation'))
        try:
            for x in obj(query)['query']['pages']:
                if x.get('pageid') and 'disambiguation' not in x.get('pageprops',{}):idx.add(domain,tag,x['title'],tag,wikiurl(x['title']))
            idx.origins.append(query)
        except Exception:idx.failed.append(query)
    idx.save(1100)


def screen():
    """Build a bounded, reproducible catalogue of works, never of playback URLs."""
    import unicodedata
    idx=Index('screen','TVmaze · https://www.tvmaze.com/api · selected and regrouped programme metadata, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ · Television Academy nominees · BFI Sight and Sound film directories')
    def identity(name):
        name=unicodedata.normalize('NFKC',name).casefold()
        name=re.sub(r'\s*\((?:\d{4} )?(?:[\w-]+ )?(?:films?|tv series|tv shows?|miniseries|television series|television film|anime|电影|電視劇|电视剧)\)$','',name)
        return ''.join(ch for ch in name if ch.isalnum())
    names=set(); addresses=set()
    for path in ROOT.glob('*.json.gz'):
        if path==idx.path:continue
        for field,group,title,detail,url in json.loads(gzip.decompress(path.read_bytes()))['rows']:
            addresses.add(url);names.add(identity(title))
    def include(group,title,detail,url):
        title=tidy(title)
        token=identity(title)
        if not token or token in names or url in addresses or len(title)>200:return
        if re.match(r'^(?:untitled\b|tba$|\W+$)',title,re.I):return
        idx.add('影视与表演',group,title,detail,url)
        names.add(token);addresses.add(url)
    def read_page(u,parse):
        try:
            with urlopen(Request(u,headers={'User-Agent':'Again/1.0 (public screen catalogue; metadata only)'}),timeout=18) as f:
                if not f.url.startswith('https://'):raise ValueError('unexpected redirect')
                data=f.read(6_000_001)
            if len(data)>6_000_000:raise ValueError('oversized metadata')
            result=parse(data,u)
            if not result:raise ValueError('empty directory')
            idx.origins.append(u)
            return result
        except Exception as e:
            print('skip',u,str(e)[:75],flush=True)
            idx.failed.append(u)
            if getattr(e,'code',None)==429:sleep(5)
            return []
    def films(data,u):
        root=html.fromstring(data.decode('utf-8'))
        rows=[]
        for a in root.xpath('//a[starts-with(@href,"/film/")][h1]'):
            if not re.fullmatch(r'/film/[a-f0-9-]{36}/[^/?#]+',a.get('href')):continue
            title=tidy(a.find('h1').text_content())
            info=[tidy(p.text_content()) for p in a.xpath('./p')]
            if not any(re.match(r'^\d{4}\b',s) for s in info):continue
            rows.append((title,' · '.join(info),urljoin(u,a.get('href'))))
        return rows
    def limited(data,u):
        root=html.fromstring(data.decode('utf-8'))
        return [(tidy(a.text_content()),urljoin(u,a.get('href'))) for a in root.xpath(
            '//div[contains(@class,"awards_category__nomination_showcase")]//h3/a[starts-with(@href,"/shows/")]')]
    def series(data,u):
        rows=[]
        for x in json.loads(data):
            if x.get('type') not in ('Scripted','Animation','Documentary'):continue
            language=tidy(x.get('language'));stamp=x.get('premiered') or ''
            if not language or not re.fullmatch(r'\d{4}-\d\d-\d\d',stamp) or stamp>str(date.today()):continue
            url=x.get('url','')
            if not re.fullmatch(r'https://www\.tvmaze\.com/shows/'+str(x['id'])+r'/[^/?#]+',url):continue
            channel=x.get('network') or x.get('webChannel') or {}
            country=(channel.get('country') or {}).get('name')
            outlet=' · '.join(filter(None,[channel.get('name'),'平台地区 '+country if country else '']))
            detail=' · '.join(filter(None,['TVmaze',stamp[:4]+' 首播',language,outlet,', '.join(x.get('genres') or [])]))
            rows.append((x['type'],language,x['name'],detail,url))
        return rows
    # Index pages follow persistent numeric ID ranges. Do not order by rating or popularity.
    from hashlib import sha256
    def collect_shows():
        buckets=defaultdict(list)
        for page in range(3,357,21):
            u=f'https://api.tvmaze.com/shows?page={page}'
            for kind,lang,title,detail,url in read_page(u,series):
                buckets[(kind,lang)].append((title,detail,url))
            sleep(.65)
        return buckets
    def collect_films():
        collected=[]
        for slug,source in [('greatest-films-all-time','影评人'),('directors-100-greatest-films-all-time','导演')]:
            u='https://www.bfi.org.uk/sight-and-sound/'+slug
            for title,detail,url in read_page(u,films):
                collected.append(('电影 · 视与听片单',title,'BFI · Sight and Sound · '+source+'片单 · '+detail,url))
            sleep(.65)
        return collected
    def collect_limited():
        collected=[]
        for year in range(2015,2026):
            slug='outstanding-limited-or-anthology-series' if year>=2025 else 'outstanding-miniseries'
            u=f'https://www.televisionacademy.com/awards/nominees-winners/{year}/{slug}'
            for title,url in read_page(u,limited):
                collected.append(('迷你剧与独立单元剧',title,f'Television Academy · {year} 年限定剧类提名目录 · 另核首播年与入选季',url))
            sleep(.65)
        return collected
    # At most one request per host at a time. Resolve collisions in a stable order.
    with ThreadPoolExecutor(max_workers=3) as ex:
        shows,flicks,limiteds=[ex.submit(fn) for fn in (collect_shows,collect_films,collect_limited)]
        for row in limiteds.result()+flicks.result():include(*row)
        buckets=shows.result()
    lang_names={'English':'英语','Japanese':'日语','Chinese':'汉语','Korean':'韩语','French':'法语',
                'Spanish':'西班牙语','Portuguese':'葡萄牙语','German':'德语','Russian':'俄语',
                'Turkish':'土耳其语','Italian':'意大利语','Arabic':'阿拉伯语','Hindi':'印地语',
                'Thai':'泰语','Dutch':'荷兰语','Tagalog':'他加禄语'}
    forms={'Scripted':'剧情剧集','Animation':'电视动画','Documentary':'纪录节目'}
    for (kind,lang),rows in sorted(buckets.items()):
        # Cap any single language per format, with a reproducible URL-based sample.
        group=forms[kind]+' · '+lang_names.get(lang,'其他语种')
        for title,detail,url in sorted(rows,key=lambda x:sha256(x[-1].encode()).digest())[:160]:
            include(group,title,detail,url)
    idx.origins.sort();idx.failed.sort()
    counts=Counter(r[1].split(' · ')[0] for r in idx.rows.values())
    if any(counts[k]<n for k,n in [('剧情剧集',400),('电视动画',70),('纪录节目',70),('迷你剧与独立单元剧',20),('电影',70)]):
        raise ValueError('Incomplete screen coverage; previous index retained: '+str(counts))
    idx.save(800)

def periodicals():
    from refresh import refresh
    refresh(True,'periodicals')

if __name__=='__main__':
    jobs={f.__name__:f for f in (vital,museum,unesco,nobel,editorial,industry,everyday,wals,now,focus,periodicals,screen)}
    todo=sys.argv[1:] or list(jobs)
    with ThreadPoolExecutor(max_workers=3) as ex:
        tasks={name:ex.submit(jobs[name]) for name in todo if name!='screen'}
        for name,t in tasks.items():
            try:t.result()
            except Exception as e:print('ERROR:',name,repr(e),flush=True);raise
    if 'screen' in todo:screen()
