import datetime as dt, importlib.util, json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('evidence',ROOT/'scripts/refresh-community-evidence.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
stamp='2026-10-11T16:00:00Z'
fixture='''<h2>Big Banks/Banks With Regular Sign Up Bonuses</h2>
<h3><span id="Synthetic_Bank">Synthetic Bank</span></h3>
<p>The following count as a direct deposit:</p>
<ul><li>Fidelity: <a href="/x/#comment-2">1</a></li>
<li>Chase: <a href="/x/#comment-3">1</a> (didn't work)</li>
<li>Ally: <a href="javascript:alert(1)">bad</a></li>
<li><s>Wise: <a href="/x/#comment-4">1</a></s></li>
<li>Capital One: <a href="/x/#comment-4">1</a><ul><li>Unknown sub-product</li></ul></li></ul>
<p>The following didn’t work:</p>
<ul><li>PNC: <a href="/y/#comment-5">1</a></li></ul>
<h3>Unlisted Bank</h3><p>The following count as a direct deposit:</p><ul><li>Fidelity: <a href="/z/">1</a></li></ul>
<div id="comments"><h3>Synthetic Bank</h3><p>The following count as a direct deposit:</p><ul><li>Robinhood: <a href="/z/">Fake comment</a></li></ul></div>'''
rows=m.parse_index(fixture,{'synthetic bank':'Synthetic Bank'},stamp)
assert len(rows)==2,rows
assert {r['outcome'] for r in rows}=={'worked','failed'}
assert all(r['checkedAt']=='2026-10-11' and r['firstSeenAt']=='2026-10-11' for r in rows)
assert all('eventDate' not in r and 'reportedAt' not in r and r['link']==m.DOC_URL+'#Synthetic_Bank' for r in rows)
assert 'Fake comment' not in json.dumps(rows)
first=m.merge_snapshot(m.initial(),stamp,rows,'ok','restricted')
assert len(first['reports'])==2 and first['sources'][1]['status']=='restricted'
later='2026-10-12T16:00:00Z'
outage=m.merge_snapshot(first,later,[],'unavailable','restricted')
assert outage['reports']==first['reports'] and outage['sources'][0]['lastSuccessfulAt']==stamp
new_rows=[dict(rows[0],checkedAt='2026-10-12',firstSeenAt='2026-10-12')]
renew=m.merge_snapshot(first,later,new_rows,'ok','restricted')
assert len(renew['reports'])==2 and renew['reports'][0]['firstSeenAt']=='2026-10-11' and renew['reports'][0]['checkedAt']=='2026-10-12'
calls=[]
def policy(url):return (url==m.DOC_URL,600 if url==m.DOC_URL else 0)
def fetch(url):calls.append(url);assert url==m.DOC_URL;return '<h2>Big Banks</h2><h3>PNC</h3><p>The following count as a direct deposit:</p><ul><li>Ally: <a href="/pnc/">1</a></li></ul>'
waits=[]
result=m.collect(m.initial(),now=lambda:stamp,fetch=fetch,policy=policy,wait=waits.append)
assert calls==[m.DOC_URL] and waits==[600] and result['sources'][1]['status']=='restricted'
assert result['sources'][0]['status']=='ok' and len(result['reports'])==1
calls.clear()
denied=m.collect(first,now=lambda:later,fetch=fetch,policy=lambda url:(False,0),wait=waits.append)
assert calls==[] and denied['reports']==first['reports']
print('Community evidence collector passed explicit categories, safe references, robots delay, no Reddit scraping, original dates, and outage retention.')
