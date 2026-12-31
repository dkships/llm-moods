import sys,json,os
B=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,B)
from openai_split import split
O='https://openai.com/index/'
API='https://developers.openai.com/api/docs/changelog'
CRN='https://help.openai.com/en/articles/6825453-chatgpt-release-notes'
CDX='https://developers.openai.com/codex/changelog'
posts=[('GPT-5.3-Codex','introducing-gpt-5-3-codex'),('GPT-5.3-Codex-Spark','introducing-gpt-5-3-codex-spark'),('GPT-5.3 Instant','gpt-5-3-instant'),('GPT-5.4','introducing-gpt-5-4'),('GPT-5.4 mini, GPT-5.4 nano','introducing-gpt-5-4-mini-and-nano'),('GPT-5.5','introducing-gpt-5-5'),('GPT-5.5 Instant','gpt-5-5-instant'),('GPT-5.6 Sol, GPT-5.6 Terra, GPT-5.6 Luna','gpt-5-6'),('GPT-6 Astra','gpt-6-astra'),('GPT-6 Sol, GPT-6 Luna','introducing-gpt-6-sol-and-luna'),('GPT-6.1 Sol','introducing-gpt-6-1-sol'),('GPT-6.1 Terra','introducing-gpt-6-1-terra'),('GPT-6.2 Astra, GPT-6.2 Sol','introducing-gpt-6-2-astra-sol'),('GPT-6.3 Astra','introducing-gpt-6-3-astra')]
with open(B+'openai_blocks.jsonl','w') as f:
    for m,s in posts:
        out=split(B+'openai_raw/'+s+'.html')[0]
        for i,(k,t) in enumerate(out,1):
            f.write(json.dumps({'model':m,'url':O+s+'/','order':i,'kind':k,'text':t},ensure_ascii=False)+'\n')
        print(m,len(out))
P='Price per developers.openai.com model page as served 2026-12-31, not an archived launch-day copy.'
def L(model,date,slug,second,pi,po,pred,ppi,ppo,av,conf='confirmed',notes=''):
    return dict(lab='OpenAI',model=model,launch_date=date,official_url=O+slug+'/',second_source_url=second,price_in=pi,price_out=po,predecessor=pred,pred_price_in=ppi,pred_price_out=ppo,availability=av,date_confidence=conf,notes=notes)
rows=[
L('GPT-5.3-Codex','2026-02-05','introducing-gpt-5-3-codex',CRN,None,None,'GPT-5.2-Codex',1.75,14,'Paid ChatGPT plans in Codex app, CLI, IDE and web; no API at launch.',notes='API followed 2026-02-24 at $1.75/$14 (API changelog). RSS stamps 2026-02-05 00:00 GMT (Feb 4 Pacific); page and release notes say Feb 5. Predecessor API price dates from 2026-01-14.'),
L('GPT-5.3-Codex-Spark','2026-02-12','introducing-gpt-5-3-codex-spark',CDX,None,None,None,None,None,'Research preview for ChatGPT Pro users in Codex app, CLI, IDE extension; not in API at launch.',notes='No direct predecessor (new tier). Deprecated 2026-09-14 per Codex changelog.'),
L('GPT-5.3 Instant','2026-03-03','gpt-5-3-instant',API,1.75,14,'GPT-5.2 Instant',1.75,14,'All ChatGPT users; API as gpt-5.3-chat-latest.',notes=P+' A fallback-only GPT-5.3 Instant Mini shipped 2026-04-09 (release notes), listed in exclusions.'),
L('GPT-5.4','2026-03-05','introducing-gpt-5-4',API,2.50,15,'GPT-5.2',1.75,14,'ChatGPT (as GPT-5.4 Thinking, Plus/Team/Pro), Codex and API; GPT-5.4 Pro also released.',notes='GPT-5.4 Pro is in the same post (higher price tier).'),
L('GPT-5.4 mini','2026-03-17','introducing-gpt-5-4-mini-and-nano',API,0.75,4.50,'GPT-5 mini',0.25,2,'API, Codex and ChatGPT (Free and Go via Thinking; fallback for others).',notes='ChatGPT release notes date the ChatGPT rollout 2026-03-18. Predecessor price from current pricing data.'),
L('GPT-5.4 nano','2026-03-17','introducing-gpt-5-4-mini-and-nano',API,0.20,1.25,'GPT-5 nano',0.05,0.40,'API only.',notes='Predecessor price from current model page data.'),
L('GPT-5.5','2026-04-23','introducing-gpt-5-5',API,5,30,'GPT-5.4',2.50,15,'ChatGPT and Codex paid plans on Apr 23; API Apr 24; GPT-5.5 Pro also released.',notes='Post carries a later update dated April 24 about API availability (dropped from blocks).'),
L('GPT-5.5 Instant','2026-05-05','gpt-5-5-instant',API,5,30,'GPT-5.3 Instant',1.75,14,'All ChatGPT users as default model; API via chat-latest.',notes='API price is that of the chat-latest alias on its current model page, not stated in the launch post. Post had a June 9 update (dropped). Updated 2026-05-28.'),
L('GPT-5.6 Sol','2026-07-09','gpt-5-6',API,5,30,'GPT-5.5',5,30,'GA in ChatGPT (eligible paid plans), Codex and API.',notes='Partner-only preview 2026-06-26 (previewing-gpt-5-6-sol). Price cut to $4/$20 on 2026-08-21.'),
L('GPT-5.6 Terra','2026-07-09','gpt-5-6',API,2.50,15,None,None,None,'GA in ChatGPT, Codex and API; availability varies by plan.',notes='New tier name; post compares it with GPT-5.5 ($5/$30). Cut to $2/$12 on 2026-07-30.'),
L('GPT-5.6 Luna','2026-07-09','gpt-5-6',API,1,6,None,None,None,'GA in ChatGPT, Codex and API; availability varies by plan.',notes='New tier name. Cut 80% to $0.20/$1.20 on 2026-07-30.'),
L('GPT-6 Astra','2026-09-03','gpt-6-astra','https://9to5mac.com/2026/09/04/openai-releasing-major-upgrade-to-chatgpt-and-codex-with-gpt-6-astra-details-here/',10,50,'GPT-5.6 Sol',4,20,'Limited organizations Sep 3; Business/Pro then Plus from Sep 4; API.','single-source',notes='Official post, API changelog and release notes are dated Sep 3, and release notes that day say not yet generally available. Sep 4 broad rollout comes from 9to5Mac update only. API changelog lists gpt-6-astra under Sep 3, so API access date is unclear. Follow-up business post 2026-09-09 (gpt-6-astra-next-generation-work) not extracted into blocks.'),
L('GPT-6 Sol','2026-09-22','introducing-gpt-6-sol-and-luna',API,2,10,'GPT-5.6 Sol',4,20,'ChatGPT Work and Codex (paid plans) and API.',notes='Reached ChatGPT Chat 2026-10-07 (gpt-6-for-everyone).'),
L('GPT-6 Luna','2026-09-22','introducing-gpt-6-sol-and-luna',API,0.10,0.50,'GPT-5.6 Luna',0.20,1.20,'ChatGPT Work and Codex and API.',notes='Reached Free and Go Chat 2026-10-07.'),
L('GPT-6.1 Sol','2026-09-29','introducing-gpt-6-1-sol',API,2,10,'GPT-6 Sol',2,10,'ChatGPT Work and Codex (paid plans) and API.'),
L('GPT-6.1 Terra','2026-10-26','introducing-gpt-6-1-terra',API,1,5,'GPT-5.6 Terra',2,12,'ChatGPT Work and Codex (Plus, Pro, Enterprise, Edu) and API.'),
L('GPT-6.2 Astra','2026-11-17','introducing-gpt-6-2-astra-sol',API,8,40,'GPT-6 Astra',10,50,'ChatGPT Work, Codex and API.'),
L('GPT-6.2 Sol','2026-11-17','introducing-gpt-6-2-astra-sol',API,2,10,'GPT-6.1 Sol',2,10,'ChatGPT Work, Codex and API.'),
L('GPT-6.3 Astra','2026-12-11','introducing-gpt-6-3-astra',API,8,40,'GPT-6.2 Astra',8,40,'ChatGPT and Codex paid plans and API.'),
]
with open(B+'openai_ledger.jsonl','w') as f:
    for r in rows: f.write(json.dumps(r,ensure_ascii=False)+'\n')
ex=[('GPT-5.2-Codex','Public in Codex 2025-12-18, outside window; only API access (2026-01-14) fell in 2026.'),
('GPT-5.6 preview (2026-06-26)','Vetted partners only; GA counted 2026-07-09.'),
('GPT-6 in Chat (2026-10-07)','Rollout of existing GPT-6 Sol/Luna to Chat with Intelligent UI; no new model name. Page saved in openai_raw.'),
('GPT-5.3 Instant Mini (04-09), GPT-5.5 Instant Mini (07-06)','Rate-limit fallbacks, release-note only, no launch post, not selectable, not in API. JUDGMENT CALL.'),
('GPT-5.2 Instant / GPT-5.3 Instant / GPT-5.5 Instant updates; chat-latest snapshots; GPT-6 Chat tone update; Ultrafast; GPT-6 Pro updates','Updates or speed tiers of already-counted models.'),
('GPT-5.5-Cyber, GPT-5.6-Cyber, GPT-6 Cyber, GPT-6.2 Cyber','Vetted/approved organizations only.'),
('GPT-Rosalind, GPT-6 Rosalind','Trusted-access life-sciences only.'),
('GPT-Ada (Voyager)','Voyager program only.'),
('Healthcare and Law model configurations','Eligible-customer configurations of counted models.'),
('GPT Image 2/2.5/2.6, GPT-Live 1/1.1/1.2, GPT-Realtime-2/2.1, Transcribe, audio models, Sora','Image/audio/voice/video.'),
('gpt-oss-safeguard items','Open-weight only.')]
with open(B+'openai_excluded.jsonl','w') as f:
    for m,r in ex: f.write(json.dumps({'model':m,'reason':r},ensure_ascii=False)+'\n')
print(len(rows))
