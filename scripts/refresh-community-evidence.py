#!/usr/bin/env python3
"""Bounded, public publisher-index checks; never scrape Reddit comments or user data."""
import datetime as dt
import hashlib
import json
import re
import sys
import time
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urljoin, quote

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'data/community-evidence.json'
DOC_URL = 'https://www.doctorofcredit.com/knowledge-base/list-methods-banks-count-direct-deposits/'
REDDIT_URL = 'https://www.reddit.com/r/churning/search/?q=Bank%20Bonus%20Weekly&restrict_sr=1&sort=new'
UA = 'BonusTrackerPublicResearch'
MAX_BYTES = 4 * 1024 * 1024
MAX_REPORTS = 120
MAX_NEW = 48
SENDER_NAMES = ('Ally','American Express','Bank of America','Bluevine','Capital One','Charles Schwab','Chase','Chime','Current','Discover','E*TRADE','Fidelity','Fifth Third','Navy Federal','PNC','Robinhood','SoFi','Treasury Direct','U.S. Bank','USAA','Vanguard','Wealthfront','Wise')
def utcnow(): return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
def normalize(s): return re.sub(r'[^a-z0-9]+',' ',s.lower()).strip()
SENDERS = {normalize(s):s for s in SENDER_NAMES}
def curated_banks():
    raw=(ROOT/'community-reports.js').read_text(encoding='utf-8')
    data=json.loads(raw[raw.index('{'):raw.rindex('}')+1])
    return {normalize(r['bank']):r['bank'] for r in data['reports'] if r.get('bank')}
def initial():
    return {'schemaVersion':1,'checkedAt':None,'sources':[
      {'id':'doc','status':'pending','checkedAt':None,'lastSuccessfulAt':None,'url':DOC_URL},
      {'id':'reddit','status':'pending','checkedAt':None,'lastSuccessfulAt':None,'url':REDDIT_URL}],'reports':[]}
def valid_reference(value):
    try:
        url=urlsplit(urljoin(DOC_URL,value))
        return url.scheme=='https' and url.hostname in ('www.doctorofcredit.com','www.reddit.com','reddit.com') and not url.username and not url.password and url.port in (None,443) and bool(url.path.strip('/')) and len(url.geturl())<=500
    except (ValueError,TypeError):return False
class IndexReader(HTMLParser):
    """Only explicit outcome headings + simple linked sender rows of known public banks."""
    def __init__(self,banks):
        super().__init__(convert_charrefs=True);self.banks=banks;self.started=False;self.stopped=False
        self.block=None;self.text=[];self.bank=None;self.anchor='';self.heading_id='';self.outcome=None;self.row=None;self.rows=[];self.strike=0
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if attrs.get('id') in ('comments','respond','commentform'):self.stopped=True
        if self.stopped:return
        if tag in ('h2','h3','h4','p') and self.row is None:
            self.block=tag;self.text=[];self.heading_id=attrs.get('id','')
        if tag=='span' and self.block=='h3' and not self.heading_id:self.heading_id=attrs.get('id','')
        if not self.started:return
        if tag=='li':
            if self.row is not None:self.row['nested']=True;self.row['depth']+=1
            else:self.row={'parts':[],'links':[],'depth':1,'nested':False,'strike':False}
        if self.row and tag in ('s','strike','del'):self.row['strike']=True
        if self.row and tag=='a' and attrs.get('href') and valid_reference(attrs['href']):self.row['links'].append(attrs['href'])
    def handle_data(self,text):
        if self.stopped:return
        if self.block and self.row is None:self.text.append(text)
        if self.row is not None and self.row['depth']==1:self.row['parts'].append(text)
    def handle_endtag(self,tag):
        if self.stopped:return
        if self.row and tag=='li':
            self.row['depth']-=1
            if self.row['depth']==0:
                row=self.row;self.row=None
                if self.bank and self.outcome and row['links'] and not row['nested'] and not row['strike']:
                    raw=' '.join(''.join(row['parts']).split())
                    # No mixed, qualified, or contradictory wording is auto-classified.
                    if not re.search(r"didn.t|doesn.t|not work|no longer|waiv|fee|may |might |used to|formerly|(?:did|does) work|business|savings|brokerage|not count",raw,re.I):
                        name=normalize(raw.split(':',1)[0].split('(',1)[0])
                        sender=SENDERS.get(name)
                        if sender:self.rows.append((self.bank,sender,self.outcome,self.anchor))
            return
        if tag!=self.block:return
        text=' '.join(''.join(self.text).split());self.block=None
        if tag=='h2' and 'big banks' in text.lower():self.started=True;self.outcome=None;return
        if not self.started:return
        if tag=='h3':
            self.bank=self.banks.get(normalize(text));self.outcome=None
            self.anchor=self.heading_id if re.fullmatch(r'[A-Za-z0-9_.-]{1,80}',self.heading_id or '') else ''
        elif tag=='h4':self.outcome=None
        if self.bank:
            text=text.lower().replace('’',"'").strip(' :.!')
            if re.fullmatch(r'(the following|these methods) (count|work) (as a |as )?direct deposits?',text):self.outcome='worked'
            elif re.fullmatch(r"(the following|these methods) (didn't work|do not count(?: as direct deposits?)?|no longer count(?: as direct deposits?)?)",text):self.outcome='failed'
def parse_index(html,banks=None,at=None):
    stamp=at or utcnow();day=stamp[:10];parser=IndexReader(banks or curated_banks());parser.feed(html)
    if not parser.started:raise ValueError('Publisher article structure not recognized')
    per_bank={};seen=set();out=[]
    for bank,sender,outcome,anchor in parser.rows:
        ident=(bank,sender,outcome)
        if ident in seen or per_bank.get(bank,0)>=3:continue
        seen.add(ident);per_bank[bank]=per_bank.get(bank,0)+1
        rid='doc-index-'+hashlib.sha256('|'.join(ident).encode()).hexdigest()[:16]
        out.append({'id':rid,'bank':bank,'method':sender+' → '+bank,'outcome':outcome,
                    'link':DOC_URL+('#'+quote(anchor,safe='_.-') if anchor else ''),'checkedAt':day,'firstSeenAt':day})
        if len(out)>=MAX_NEW:break
    if not out:raise ValueError('No explicit, linked publisher categories matched')
    return out
def merge_snapshot(previous,at,rows,doc_status,reddit_status):
    old={r['id']:r for r in previous.get('reports',[]) if isinstance(r,dict) and isinstance(r.get('id'),str)}
    # Original dates retained for disappeared or unavailable results; never clear prior reports.
    if doc_status=='ok':
        for row in rows:
            if row['id'] in old:old[row['id']]={**row,'firstSeenAt':old[row['id']].get('firstSeenAt',row['firstSeenAt'])}
            elif len(old)<MAX_REPORTS:old[row['id']]=row
    sources=[]
    for sid,url,status in [('doc',DOC_URL,doc_status),('reddit',REDDIT_URL,reddit_status)]:
        past=next((s for s in previous.get('sources',[]) if s.get('id')==sid),{})
        sources.append({'id':sid,'status':status,'checkedAt':at,'lastSuccessfulAt':at if status=='ok' else past.get('lastSuccessfulAt'),'url':url})
    return {'schemaVersion':1,'checkedAt':at,'sources':sources,'reports':list(old.values())}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        raise ValueError('Unexpected source redirect')
def download(url,limit=MAX_BYTES):
    req=urllib.request.Request(url,headers={'User-Agent':UA+'/1.0 (+https://load66.github.io/bonus-tracker/)'})
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=25) as resp:
        if resp.geturl()!=url:raise ValueError('Unexpected redirect')
        raw=resp.read(limit+1)
        if len(raw)>limit:raise ValueError('Response exceeds safe bounds')
        return raw.decode('utf-8',errors='strict')
def robots(url):
    parsed=urlsplit(url);rp=urllib.robotparser.RobotFileParser()
    raw=download(parsed.scheme+'://'+parsed.netloc+'/robots.txt',65536)
    if not re.search(r'^\s*User-agent\s*:',raw,re.I|re.M):raise ValueError('Unrecognized robots policy')
    rp.parse(raw.splitlines())
    return rp.can_fetch(UA,url),rp.crawl_delay(UA) or rp.crawl_delay('*') or 0
def collect(previous,now=utcnow,fetch=download,policy=robots,wait=time.sleep):
    at=now();rows=[];doc_status='unavailable';reddit_status='unavailable'
    try:
        permitted,delay=policy(DOC_URL)
        if not permitted:doc_status='restricted'
        elif delay>900:doc_status='restricted'
        else:
            if delay>0:wait(delay)
            rows=parse_index(fetch(DOC_URL),at=now());doc_status='ok'
    except Exception as exc:print('Publisher index unavailable:',type(exc).__name__,file=sys.stderr)
    # Do not crawl Reddit threads or comments. The public robots policy is
    # checked only; if permission changes, explicit source review is needed.
    try:
        permitted,_=policy(REDDIT_URL);reddit_status='needs-review' if permitted else 'restricted'
    except Exception:pass
    return merge_snapshot(previous,now(),rows,doc_status,reddit_status)
def main():
    previous=json.loads(OUTPUT.read_text()) if OUTPUT.exists() else initial()
    if previous.get('schemaVersion')!=1 or not isinstance(previous.get('reports'),list) or len(previous['reports'])>MAX_REPORTS or not isinstance(previous.get('sources'),list):raise ValueError('Existing snapshot needs review; no replacement performed')
    # On every failure retain the earlier good snapshot and original dates.
    result=collect(previous)
    temp=OUTPUT.with_suffix('.tmp');temp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');temp.replace(OUTPUT)
    print('Community index:',result['sources'][0]['status'],'retained report count',len(result['reports']))
if __name__=='__main__':main()
