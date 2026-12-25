"""builds ../folyu-brand-guidelines.pdf; give page numbers to preview only those pages"""
from kit import *
from pathlib import Path
import tempfile
import sys
c=C
CSS=FONT+VARS+'''
@page{size:1600px 900px;margin:0}*{box-sizing:border-box;margin:0;padding:0}html{-webkit-print-color-adjust:exact}
body{font-family:HK;color:var(--ink);font-size:23px;line-height:1.45;font-weight:400;width:1600px}
.pg{width:1600px;height:900px;position:relative;overflow:hidden;background:var(--paper);page-break-after:always;break-after:page}
.pg:last-child{page-break-after:auto;break-after:auto}
.deep{background:var(--deep);color:var(--paper)}.green{background:var(--green);color:var(--paper)}.white{background:#fff}
svg{display:block;overflow:visible}.big{position:absolute;inset:0;width:1600px;height:900px;overflow:hidden}
.abs{position:absolute}h2{font-size:58px;line-height:1.05;font-weight:560;letter-spacing:-.032em;text-wrap:balance}h3{font-size:25px;line-height:1.3;font-weight:600;letter-spacing:-.01em}
.mut{color:var(--muted)}.sm{font-size:19px;line-height:1.42}.no{position:absolute;right:40px;bottom:28px;font-size:17px;color:var(--muted);font-variant-numeric:tabular-nums}.deep .no,.green .no{color:var(--pale)}
p,td{text-wrap:pretty}.nr{font-family:NR;font-variation-settings:"opsz" 22}
.pill{display:inline-block;border:1.5px solid var(--line);border-radius:99px;padding:3px 14px 4px;font-size:16px;line-height:1.35;background:#fff;color:var(--ink)}
.w1{font-weight:350}.w2{font-weight:500}.w3{font-weight:680}.w4{font-weight:850;color:var(--red)}
.btn{display:inline-flex;align-items:center;gap:10px;background:var(--green);color:#fff;font-weight:600;border-radius:10px;padding:13px 20px;font-size:18px;line-height:1.2}
.btn2{display:inline-flex;align-items:center;gap:10px;background:#fff;border:1.5px solid var(--line);font-weight:550;border-radius:10px;padding:11.5px 18px;font-size:18px;line-height:1.2}
kbd{font:500 13px HK;border:1px solid var(--line);border-radius:5px;padding:1px 6px;color:var(--muted)}.btn kbd{border-color:#ffffff66;color:#fff}
.card{background:#fff;border:1px solid var(--line);border-radius:16px}
table{border-collapse:collapse;width:100%}td{vertical-align:top;padding:17px 0;border-top:1px solid var(--line)}
'''
PG=[]
def pg(body,cls='',num=True): PG.append(f'<section class="pg {cls}">{body}'+(f'<div class="no">{len(PG)+1}</div>' if num else '')+'</section>')
at=lambda x,y,w,b,st='',cl='':f'<div class="abs {cl}" style="left:{x}px;top:{y}px;width:{w}px;{st}">{b}</div>'

# 1 cover
pg(big(1010,800,440,c['paper'],c['paper'],c['pale'])+at(96,88,380,wm(380,c['paper'],c['pale']))+at(96,664,430,'<h2 style="font-size:46px;white-space:nowrap">Invoice follow-ups<br>you approve</h2><p style="margin-top:22px;color:var(--pale)">Brand guidelines, December 2026</p>'),'deep',False)

# 2 idea
pg(at(96,92,1408,wm(1408))+at(96,704,640,'<h2 style="font-size:44px">The o is a dial, because the owner stays in control</h2>')+at(836,706,640,'<p>Agency owners worry that software will annoy a good client. So in Folyu every client has a dial, and it sets how much may go out without asking first. That control is the reason to choose Folyu, so it is the logo.</p>'))

# 3 tagline
def hi(s):
    out='';want=list('folyu');i=0
    for ch in s:
        if i<5 and ch==want[i] and (i>0 or s_index[0]>=1): out+=f'<span style="color:var(--green)">{ch}</span>'; i+=1
        else: out+=ch
        if ch==' ': s_index[0]+=1
    return out
s_index=[0]
pg(at(90,120,1440,f'<h2 style="font-size:166px;line-height:1;letter-spacing:-.045em;color:#ABA797;font-weight:600;text-wrap:initial">{hi("Invoice follow-ups you approve")}</h2>')
 +at(96,590,400,'<h3>The name is inside the tagline</h3><p class="mut" style="margin-top:10px">Follow up, plus you. Say it FOL-yoo, and write it with a capital F every time.</p>')
 +at(576,590,420,'<h3>Show it on first meeting</h3><p class="mut" style="margin-top:10px">Use it in the landing page header, link previews, social profiles and the footer of our own emails.</p>')
 +at(1076,590,410,'<h3>It keeps us apart from Flowlu</h3><p class="mut" style="margin-top:10px">Flowlu is project and invoicing software with a similar name. The capital F and the tagline prevent mix-ups.</p>'))

# 4 construction
k=1180/W
def cons():
    cx,cy=G['cx'],G['cy']; ux=G['ux']+R; b=G['yl'][1]; yx=b-TT/2; g=c['ink']; L=lambda x1,y1,x2,y2,w=4,col=g,d='':f'<line x1="{n(x1)}" y1="{n(y1)}" x2="{n(x2)}" y2="{n(y2)}" stroke="{col}" stroke-width="{w}" {d}/>'
    o=WM(c['pale'],c['pale'])
    o+=f'<circle cx="{n(cx)}" cy="{n(cy)}" r="{R}" fill="none" stroke="{g}" stroke-width="4"/><circle cx="{n(ux)}" cy="{n(cy)}" r="{R}" fill="none" stroke="{g}" stroke-width="4"/>'
    o+=L(cx-420*S30,cy+420*C30,cx+640*S30,cy-640*C30)+L(yx+190*S30,224-190*C30,yx-860*S30,224+860*C30)
    # equal widths: gap at the F's arm, and pointer width
    ty=ASC-356; dx=math.sqrt((R+GAP/2)**2-(ty-cy)**2); a=math.atan2(ty-cy,-dx); 
    o+=L(cx+R*math.cos(a),cy+R*math.sin(a),cx+(R+GAP)*math.cos(a),cy+(R+GAP)*math.sin(a),16,c['green'])
    m=.45*R; px_,py_=cx+m*S30,cy-m*C30; o+=L(px_-GAP/2*C30,py_-GAP/2*S30,px_+GAP/2*C30,py_+GAP/2*S30,16,c['green'])
    return f'<svg class="abs" style="left:96px;top:306px;width:1130px;height:{n(1130*H/W)}px" viewBox="0 0 {n(W)} {n(H)}">{o}</svg>'
pg(at(96,84,1100,'<h2>One circle and one angle draw the whole word</h2>')+cons()
 +at(1276,322,232,'<h3>One circle</h3><p class="mut sm" style="margin-top:6px">The dial and the bowl of the u are the same size.</p><h3 style="margin-top:34px">One angle</h3><p class="mut sm" style="margin-top:6px">The pointer and the long stroke of the y lean 30°.</p><h3 style="margin-top:34px">One gap</h3><p class="mut sm" style="margin-top:6px">The F is cut back by exactly the width of the pointer.</p>'))

# 5 symbol
rows=[('VIP','Every message waits for you. Best for your biggest clients.'),('Standard','Friendly nudges go out on their own once you’ve approved three. Firm ones wait for you.'),('Auto','Early messages go out on their own. Firm, final and large ones still wait for you.')]
pg(f'<div class="abs green" style="left:0;top:0;width:760px;height:900px"></div>'+big(318,560,232,c['paper'],c['paper'],c['pale'])
 +at(860,84,650,'<h2>The symbol is the dial, set to Standard</h2>')
 +''.join(at(860,286+i*152,650,f'<div style="display:flex;gap:34px;align-items:center">{dl(104,i)}<div><h3>{a}</h3><p class="mut" style="margin-top:4px">{b}</p></div></div>') for i,(a,b) in enumerate(rows))
 +at(860,752,650,'<p>New clients start on Standard, so the logo always points there. In the product the dial turns, but in the logo it never does. Open dial-demo.html to see it move.</p>'))

# 6 sizes and space
row=''.join(f'<div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:16px;height:210px">{s}<span class="sm mut">{t}</span></div>' for s,t in [(dl(150),'150'),(dl(96),'96'),(dl(64),'64'),(dl(48),'48'),(dl(32),'32'),(sm(24),'24'),(sm(20),'20'),(sm(16),'16')])
pad=262*420/W
pg(at(96,84,1100,'<h2>Below 32 pixels, drop the stops</h2>')+at(96,230,1000,f'<div style="display:flex;gap:44px;align-items:flex-end">{row}</div>')
 +at(1150,262,350,'<p>From 32 px up, use the full symbol. Smaller than that, use the small one: just the knob, with a heavier pointer so it stays visible in a browser tab.</p>')
 +f'<div class="abs" style="left:96px;top:520px;width:1408px;height:1px;background:var(--line)"></div>'
 +at(96,566,0,f'<div style="background:var(--wash);width:{420+2*pad:.0f}px;padding:{pad:.0f}px"><div style="background:var(--paper)">{wm(420)}</div></div>')
 +at(690,582,360,'<h3>Clear space</h3><p class="mut" style="margin-top:8px">Leave half a dial of empty space on every side of the wordmark.</p>')
 +at(1150,582,350,f'<h3>Smallest wordmark</h3><p class="mut" style="margin-top:8px">64 px wide. If there is less room, use the symbol.</p><div style="margin-top:22px">{wm(64)}</div>'))

# 7 versions
def t7(x,y,w,h,bg,b,f,col): return f'<div class="abs" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;background:{bg};display:grid;place-items:center">{b}<span class="abs sm" style="left:32px;bottom:22px;color:{col}">{f}</span></div>'
v=lambda i,o,s=330:wm(s,i,o)
pg(t7(0,0,800,450,c['paper'],v(c['ink'],c['green'],430),'folyu-wordmark, the first choice',c['muted'])+t7(800,0,800,450,c['deep'],v(c['paper'],c['pale'],430),'folyu-wordmark-reversed, on deep green',c['pale'])
 +t7(0,450,533,450,'#fff',lock(420),'folyu-tagline, on first meeting',c['muted'])+t7(533,450,534,450,'#E7E3D6',v(c['ink'],c['ink'],300),'folyu-wordmark-ink, for one-colour print',c['muted'])+t7(1067,450,533,450,c['green'],v('#fff','#fff',300),'folyu-wordmark-white, on green or photos','#fff'),num=False)

# 8 don'ts
def ty(s,sz=100,st=''): return f'<span style="font-size:{sz}px;font-weight:600;letter-spacing:-.03em;line-height:1;{st}">{s}</span>'
turn=f'<svg style="width:270px;height:{270*H/W:.0f}px" viewBox="0 0 {n(W)} {n(H)}">{P(LET,c["ink"])}{P(dial(G["cx"],G["cy"],R,-60,w=GAP/R),c["green"])}</svg>'
shadow=f'<svg style="width:270px;height:{270*H/W:.0f}px;filter:drop-shadow(0 7px 5px #0007)" viewBox="0 0 {n(W)} {n(H)}">{WM(c["ink"],c["green"])}</svg>'
D=[(ty('folyu',104),'Don’t start it in lowercase'),(ty('Folyu',104),'Don’t type it. Use the drawn files'),(f'<div style="display:flex;align-items:center;gap:20px">{dl(92)}{wm(220)}</div>','Don’t put the symbol beside the wordmark'),(turn,'Don’t turn the pointer'),(wm(270,c['ink'],'#D9622B'),'Don’t recolour the knob'),(shadow,'Don’t add shadows or effects')]
pg(at(96,84,1100,'<h2>What not to do</h2>')+at(96,220,1408,'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:34px 28px">'+''.join(f'<div><div style="background:#fff;height:210px;display:grid;place-items:center;border-radius:4px">{a}</div><p style="margin-top:12px">{b}</p></div>' for a,b in D)+'</div>'))
# 9 colour
def blk(x,y,w,h,bg,fg,name,hx,use): return f'<div class="abs" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;background:{bg};color:{fg};padding:28px 30px;display:flex;flex-direction:column;justify-content:flex-end"><h3>{name}</h3><span style="font-variant-numeric:tabular-nums">{hx}</span><span class="sm" style="margin-top:6px">{use}</span></div>'
sup=[('wash','Wash','Test Mode, selected rows'),('muted','Quiet ink','Second-line text'),('line','Line','Borders'),('rest','Rest','Stops not in use')]
pg(at(96,84,520,'<h2>Paper, ink and one green</h2><h3 style="margin-top:44px">Green is for what the owner can do</h3><p class="mut">Buttons, links and the dial.</p><h3 style="margin-top:26px">Money is always ink</h3><p class="mut">Paid, promised or late, an amount never turns green or red.</p><h3 style="margin-top:26px">Red appears once</h3><p class="mut">Only on the Final tone. Errors are explained in ink.</p>')
 +at(96,752,480,f'<h3>Paper</h3>{c["paper"]}<br><span class="sm">Page background</span>')
 +blk(680,0,500,470,c['green'],'#fff','Green',c['green'],'The one accent. White text on it passes AA')+blk(1180,0,420,470,c['deep'],c['paper'],'Deep green',c['deep'],'App icon, covers, large areas')
 +blk(680,470,240,430,c['ink'],c['paper'],'Ink',c['ink'],'Text and amounts')+blk(920,470,210,430,c['pale'],c['ink'],'Pale green',c['pale'],'The dial on deep green')
 +blk(1130,470,150,430,'#fff',c['ink'],'White','#FFFFFF','Cards')
 +blk(1280,470,320,130,c['red'],'#fff','Final red',c['red'],'').replace('padding:28px 30px','padding:20px 26px')
 +f'<div class="abs" style="left:1280px;top:600px;width:320px;height:300px;background:#FAF8F3;padding:16px 26px;display:grid;align-content:center;gap:13px">'+''.join(f'<div style="display:flex;gap:14px;align-items:center"><i style="width:40px;height:40px;border-radius:50%;background:{c[k]};flex:none;border:1px solid #0001"></i><span style="font-size:17px;line-height:1.3"><b style="font-weight:600">{a}</b> {c[k]}<br><span class="mut">{b}</span></span></div>' for k,a,b in sup)+'</div>',num=False)

# 10 type
pg('<div class="abs white" style="left:800px;top:0;width:800px;height:900px"></div>'
 +at(96,84,640,'<h2 style="font-size:92px;line-height:1.0;letter-spacing:-.04em">7 invoices need a nudge this week</h2>')
 +at(896,92,610,'<div style="font-family:NR;font-variation-settings:\'opsz\' 40;font-size:45px;line-height:1.32;letter-spacing:-.014em">Hi Dana, bumping invoice #1042 for the Phase 2 identity work ($6,800, due 12 days ago). Your team usually pays us around the 20th. Is anything blocked on your end that I can clear?</div>')
 +at(96,660,600,'<h3>Folyu talks in Hanken Grotesk</h3><p class="mut" style="margin-top:8px">Headlines, buttons, labels and every amount. Its figures are all the same width, so columns of money line up.</p>')
 +at(896,660,600,'<h3>The owner talks in Newsreader</h3><p class="mut" style="margin-top:8px">Any message that goes out in the owner’s name. You can tell at a glance which words a client will read.</p>'))

# 11 type sizes
def tr(s,a,b): return f'<tr><td style="width:750px;vertical-align:middle">{s}</td><td style="width:140px;vertical-align:middle"><b style="font-weight:600">{a}</b></td><td class="mut" style="vertical-align:middle">{b}</td></tr>'
T=[('<span style="font-size:60px;line-height:1.05;font-weight:560;letter-spacing:-.032em">Firm messages wait for you</span>','Headline','60 px, line 1.05, weight 560, tracking −3.2%'),
('<span style="font-size:32px;line-height:1.2;font-weight:560;letter-spacing:-.02em">Monday, January 11</span>','Title','32 px, line 1.2, weight 560, tracking −2%'),
('<span style="font-size:32px;line-height:1.2;font-weight:520;letter-spacing:-.015em">$38,400.00</span>','Amount','32 or 20 px, weight 520, ink only'),
('<span style="font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-.01em">Acme, invoice #1042</span>','Subtitle','20 px, line 1.3, weight 600'),
('<span style="font-size:16px;line-height:1.5">Folyu checks Stripe again before anything goes out.</span>','Body','16 px, line 1.5, weight 400'),
('<span style="font-size:14px;line-height:1.45" class="mut">Usually pays around the 20th</span>','Small','14 px, line 1.45, weight 400, quiet ink'),
('<span style="font-family:NR;font-size:19px;line-height:1.5">Is anything blocked on your end that I can clear?</span>','Draft','Newsreader, 19 px, line 1.5, weight 400')]
pg(at(96,84,1100,'<h2>Seven text styles cover every screen</h2>')+at(96,212,1408,'<table style="border-bottom:1px solid var(--line)">'+''.join(tr(*r) for r in T)+'</table>'))

# 12 tone
Q=[('Friendly','w1','3 days late','Hi Dana, a quick nudge on invoice #1042 for the Phase 2 identity work. Is anything blocked on your end that I can clear?'),
('Standard','w2','10 days late','Hi Dana, invoice #1042 for $6,800 was due on December 30 and is still open. Which day should I expect it?'),
('Firm','w3','3 weeks late','Hi Dana, invoice #1042 is now three weeks late. Please pay the $6,800 by Friday, January 29, or call me so we can fix what’s holding it up.'),
('Final','w4','5 weeks late','Dana, this is my last reminder about invoice #1042. If the $6,800 isn’t paid by Friday, February 12, I’ll pause our work until it is.')]
pg(at(96,84,1200,'<h2>The firmer the message, the heavier the word</h2>')
 +''.join(at(96+i*358,300,322,f'<div class="{w}" style="font-size:80px;line-height:1;letter-spacing:-.04em">{a}</div><p class="sm mut" style="margin:18px 0 22px;font-weight:400">{d}</p><p class="nr" style="font-size:25px;line-height:1.42">{q}</p>') for i,(a,w,d,q) in enumerate(Q))
 +f'<div class="abs" style="left:96px;top:738px;width:1408px;height:1px;background:var(--line)"></div>'
 +at(96,764,1000,'<p>Weight shows the tone, so nobody has to learn a colour code. Final is the one red thing in the product, and it never sends without the owner’s approval.</p>')
 +at(1170,772,340,'<div style="display:flex;gap:8px">'+''.join(f'<span class="pill {w}">{a}</span>' for a,w,_,_ in Q)+'</div>'))

# 13 voice
VV=[('Name the client, the amount and the day','You have outstanding receivables that require attention.','Acme owes $6,800. It was due 12 days ago.'),
('Say “message” or “nudge”','Touch 2 of your dunning sequence has been queued.','Your second message to Dana goes out in 15 minutes.'),
('Leave AI out of it','Our AI agent leverages insights to optimize collections.','Folyu writes a draft. You approve it, change it or skip it.'),
('Promise only what the dial does','Nothing is ever sent without your approval.','Firm and final messages always wait for you.')]
pg(at(96,84,1200,'<h2>Talk like a good assistant: short, plain and exact</h2>')
 +at(96,232,1408,'<table>'+f'<tr><td style="border:0;padding:0 0 12px;width:390px"></td><td style="border:0;padding:0 0 12px;width:460px" class="mut">Not this</td><td style="border:0;padding:0 0 12px" class="mut">This</td></tr>'
 +''.join(f'<tr><td style="padding:27px 40px 27px 0"><h3>{a}</h3></td><td style="padding:27px 50px 27px 0;font-size:25px;line-height:1.35;color:var(--muted)">{b}</td><td style="padding:27px 0;font-size:25px;line-height:1.35;font-weight:560">{d}</td></tr>' for a,b,d in VV)+'</table>'))

# 14 copy
CP=[('Test Mode is on','Test Mode is on. Every message comes to you, not to your clients.'),
('First look at Stripe','We found 11 open invoices, and $38,400 is overdue. Nothing has been sent.'),
('Weekly email subject','7 invoices need a nudge this week'),
('After approving','Going to Dana in 15 minutes. <span style="color:var(--green);font-weight:600">Undo</span>'),
('A client promises','Acme promised $4,200 by Friday, January 15. If it hasn’t arrived by Monday, we’ll draft the next message.'),
('A client pays','Acme paid $6,800, two days after your second message.'),
('Nothing to do','All clear. Nothing needs a nudge. $12,450 collected this month.'),
('Stripe is unreachable','We can’t reach Stripe, so nothing will be sent until we can. Last checked at 8:40.')]
pg(at(96,84,1100,'<h2>Copy you can use as it is</h2>')+at(96,206,1408,'<table>'+''.join(f'<tr><td style="width:350px;padding:16px 0" class="mut">{a}</td><td style="font-size:25px;line-height:1.35;padding:14px 0;font-weight:500">{b}</td></tr>' for a,b in CP)+'</table>'))

# 15 landing
cap=lambda t:f'<div class="abs" style="left:0;top:828px;width:1600px;height:72px;background:#fff;border-top:1px solid var(--line);display:flex;align-items:center;padding:0 96px;font-size:21px">{t}</div>'
def land():
    cx,cy,Rr=985,496,240; pts=[(cx+SD*Rr*math.sin(math.radians(t)),cy-SD*Rr*math.cos(math.radians(t))) for t in stops()]; r=SR*Rr
    o=big(cx,cy,Rr,c['green'],c['ink'],c['rest'])
    o+=at(96,38,300,lock(262))+at(1004,46,500,'<div style="display:flex;gap:40px;justify-content:flex-end;font-size:19px;font-weight:500"><span>How it works</span><span>Pricing</span><span>Log in</span></div>')
    o+=at(96,206,600,'<h2 style="font-size:78px;line-height:1.0;letter-spacing:-.04em;text-wrap:initial">Get paid without becoming the collections department</h2><p style="font-size:24px;line-height:1.45;margin:30px 0 34px;max-width:560px">Folyu drafts a follow-up for every late Stripe invoice. You approve it, and each client has a dial for how much you want to check.</p><span class="btn" style="font-size:21px;padding:17px 26px">Audit my overdue Stripe list, free</span>')
    o+=at(pts[0][0]-r-150,pts[0][1]-17,136,'VIP','text-align:right;font-size:23px;line-height:34px;color:var(--muted)')
    o+=at(pts[1][0]+r+14,pts[1][1]-18,250,'<b style="font-weight:600">Standard</b>','font-size:25px;line-height:36px')
    o+=at(pts[2][0]+r+14,pts[2][1]-17,90,'Auto','font-size:23px;line-height:34px;color:var(--muted)')
    o+=at(1268,540,240,'<div style="display:grid;grid-template-columns:auto auto;gap:9px 18px;justify-content:space-between;font-size:20px;line-height:1.35">'+''.join(f'<span class="{w}" style="color:var(--ink)">{a}</span><span class="mut" style="text-align:right">{b}</span>' for a,b,w in [('First nudge','goes out','w1'),('Follow-up','waits for you','w2'),('Firm','waits for you','w3'),('Final','waits for you','w4')])+'</div>')
    return o
pg(land()+cap('The landing page. The dial is the hero image. Visitors turn it, and the list shows what would wait for them.'))

# 16 inbox
K=lambda k:f'<kbd>{k}</kbd>'
def tone(sel): 
    return '<div style="display:flex;gap:4px;align-items:center;font-size:17px">'+''.join(f'<span class="{w}" style="padding:5px 13px;border-radius:99px;{"background:var(--wash)" if a==sel else ""};{"" if a==sel else "color:var(--muted)"}">{a}</span>' for a,w in zip(('Friendly','Standard','Firm','Final'),('w1','w2','w3','w4')))+'</div>'
def rw(val,nm,desc,pillw,pill,amt,note=''): return f'<div class="card" style="display:grid;grid-template-columns:62px 1fr auto 150px;gap:22px;align-items:center;padding:15px 26px 15px 22px;border-radius:14px"><div>{dl(50,val)}</div><div><div style="font-size:20px;font-weight:600;line-height:1.3">{nm} <span class="mut" style="font-weight:400;font-size:16px;margin-left:6px">{("VIP","Standard","Auto")[val]}</span></div><div class="mut" style="font-size:16px;line-height:1.4">{desc}</div></div><div style="display:flex;gap:14px;align-items:center;font-size:16px" class="mut">{note}<span class="pill {pillw}" style="{"border-color:#E3B4AA" if pill=="Final" else ""}">{pill}</span></div><div style="font-size:20px;font-weight:520;text-align:right;font-variant-numeric:tabular-nums">{amt}</div></div>'
def inbox():
    o=f'<div class="abs" style="left:0;top:0;width:1600px;height:68px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 140px;gap:44px;font-size:18px">{wm(94,st="margin-top:7px")}<b style="font-weight:600;margin-left:14px">Inbox</b><span class="mut">Clients</span><span class="mut">Settings</span><span style="margin-left:auto" class="mut">Fieldwork</span></div>'
    o+=at(140,98,820,'<h2 style="font-size:42px;letter-spacing:-.028em">4 invoices need you this week</h2><p class="mut" style="font-size:18px;margin-top:4px">Monday, January 11</p>')
    o+=at(900,102,560,'<div style="display:flex;gap:44px;justify-content:flex-end;font-size:16px;line-height:1.35" class="mut"><div><b style="font-size:26px;font-weight:520;color:var(--ink);letter-spacing:-.015em">$12,450</b><br>recovered this month</div><div><b style="font-size:26px;font-weight:520;color:var(--ink);letter-spacing:-.015em">$4,200</b><br>promised this week</div></div>')
    main=f'<div class="card" style="padding:24px 28px 24px 24px;display:grid;grid-template-columns:104px 1fr;gap:26px;border:1.5px solid var(--ink)"><div style="text-align:center;font-size:17px;font-weight:600">{dl(100)}<div style="margin:10px 14px 0 0">Standard</div></div><div><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:27px;font-weight:600;letter-spacing:-.015em">Acme</b><b style="font-size:32px;font-weight:520;letter-spacing:-.015em">$6,800.00</b></div><div class="mut" style="display:flex;justify-content:space-between;font-size:17px"><span>Invoice #1042, Phase 2 identity. Usually pays around the 20th.</span><span>12 days late</span></div><p class="nr" style="font-size:24px;line-height:1.45;margin:16px 0 18px;max-width:1010px">Hi Dana, bumping invoice #1042 for the Phase 2 identity work ($6,800, due 12 days ago). Your team usually pays us around the 20th. Is anything blocked on your end that I can clear?</p><div style="display:flex;gap:10px;align-items:center"><span class="btn">Approve {K("A")}</span><span class="btn2">Edit {K("E")}</span><span class="btn2">Snooze {K("S")}</span><span class="btn2">Skip {K("K")}</span><span style="margin-left:auto">{tone("Friendly")}</span></div></div></div>'
    o+=at(140,200,1320,'<div style="display:grid;gap:12px">'+main+rw(0,'Northline','Invoice #1038, website retainer. 22 days late.','w3','Firm','$2,140.00')+rw(2,'Bright &amp; Co','Invoice #1029, launch film. 36 days late.','w4','Final','$1,271.50','Final always waits for you')
      +f'<div class="card" style="display:grid;grid-template-columns:62px 1fr auto 150px;gap:22px;align-items:center;padding:15px 26px 15px 22px;border-radius:14px"><div>{dl(50,1)}</div><div><div style="font-size:20px;font-weight:600;line-height:1.3">Halden Partners <span class="mut" style="font-weight:400;font-size:16px;margin-left:6px">Standard</span></div><div class="mut" style="font-size:16px;line-height:1.4">Promised to pay by Friday, January 15.</div></div><div style="display:flex;gap:22px;font-size:17px;font-weight:600;color:var(--green)"><span>Looks right</span><span>Chase now</span></div><div style="font-size:20px;font-weight:520;text-align:right">$4,200.00</div></div></div>')
    return o
pg(inbox()+cap('The Money Inbox. Green marks what you can do, amounts stay ink, and the only red is a Final tone.'))

# 17 clients
ag='#3B3FA8'
mail=f'<div class="card" style="padding:30px 34px;height:560px;border-radius:14px"><div style="font-size:19px;line-height:1.5"><b style="font-weight:600">Maya Cole (Fieldwork) via Folyu</b><br><span class="mut">to dana@acme.example</span></div><div style="font-size:26px;font-weight:600;margin:20px 0 18px;letter-spacing:-.01em;line-height:1.25">Invoice #1042, Phase 2 identity</div><div style="font-family:Arial,Helvetica,sans-serif;font-size:19px;line-height:1.55">Hi Dana,<br><br>Bumping invoice #1042 for the Phase 2 identity work ($6,800, due 12 days ago). Your team usually pays us around the 20th. Is anything blocked on your end that I can clear?<br><br><span style="color:#1A56C4;text-decoration:underline">Pay it, pick a date, or tell me what’s wrong</span><br><br>Thanks,<br>Maya<div style="font-size:14px;line-height:1.5;color:#777;border-top:1px solid #e5e5e5;margin-top:26px;padding-top:12px">Fieldwork, 120 Example Street, Portland, OR 97204<br><span style="text-decoration:underline">Stop reminders to this address</span></div></div></div>'
bt=lambda t,p=0:f'<div style="border-radius:10px;padding:14px 20px;font-size:19px;font-weight:600;{"background:"+ag+";color:#fff" if p else "border:1.5px solid #D8D8E2"}">{t}</div>'
micro=f'<div style="background:#fff;border:1px solid var(--line);border-radius:14px;height:560px;padding:30px 34px"><div style="display:flex;align-items:center;gap:12px;font-size:24px;font-weight:700;color:{ag}"><i style="width:26px;height:26px;background:{ag};transform:rotate(45deg) scale(.72)"></i>Fieldwork</div><div class="mut" style="font-size:19px;margin-top:34px">Invoice #1042, Phase 2 identity</div><div style="font-size:50px;font-weight:520;letter-spacing:-.025em;line-height:1.15">$6,800.00</div><div class="mut" style="font-size:19px;margin-bottom:26px">Due December 30</div><div style="display:grid;gap:11px">{bt("Pay invoice",1)}{bt("Pick a date to pay")}{bt("Send me the PO or paperwork")}{bt("There’s a problem with this invoice")}</div></div>'
pg(at(96,84,1300,'<h2>Clients see the agency, not Folyu</h2>')+at(96,196,640,mail)+at(776,196,440,micro)
 +at(1262,200,250,'<h3>The email</h3><p class="mut sm" style="margin-top:6px">Reads like a note from the owner. The words “via Folyu” in the sender name are the only trace of us.</p><h3 style="margin-top:34px">The payment page</h3><p class="mut sm" style="margin-top:6px">Takes the agency’s logo and colour. No dial, no Folyu green and no Folyu logo.</p>')
 +at(96,794,1300,'<p class="mut sm">Names, amounts and dates throughout this guide are made up.</p>'))

# 18 icons and images
im=lambda f,st:f'<img src="{Path(ROOT,f).as_uri()}" style="display:block;{st}">'
tab=f'<div style="background:#DEDACD;border-radius:12px 12px 0 0;padding:10px 10px 0;width:430px"><div style="background:#fff;border-radius:10px 10px 0 0;padding:12px 16px;display:flex;gap:12px;align-items:center;font-size:18px;width:300px">{sm(20)}<span>Inbox, Folyu</span><span class="mut" style="margin-left:auto">×</span></div></div><div style="background:#fff;height:54px;width:430px;border-radius:0 0 12px 12px;display:flex;align-items:center;padding:0 18px;font-size:18px" class="mut">getfolyu.xyz</div>'
post=f'<div class="card" style="width:560px;overflow:hidden;border-radius:14px">{im("images/link-preview.png","width:560px")}<div style="padding:14px 20px 16px;font-size:18px;line-height:1.4"><b style="font-weight:600">Folyu. Invoice follow-ups you approve</b><br><span class="mut">getfolyu.xyz</span></div></div>'
phone=f'<div style="width:300px;height:420px;border-radius:44px 44px 0 0;background:#C9CFC2;border:10px solid var(--ink);border-bottom:0;padding:54px 28px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px 20px;align-content:start">'+''.join(f'<i style="width:62px;height:62px;border-radius:15px;background:#ffffff88"></i>' for _ in range(4))+f'<div style="width:62px;text-align:center">{appicon(62)}<span style="font-size:13px;line-height:1.7;font-weight:500">Folyu</span></div>'+''.join(f'<i style="width:62px;height:62px;border-radius:15px;background:#ffffff88"></i>' for _ in range(4))+'</div>'
pg(at(96,84,1300,'<h2>On a phone, in a tab and in a shared link</h2>')
 +at(96,232,300,phone,'height:420px')+at(96,676,300,'<h3>App icon</h3><p class="mut sm">Off-white dial on deep green.</p>')
 +at(480,232,440,tab)+at(480,372,440,'<h3>Browser tab</h3><p class="mut sm">The small symbol. It turns pale green in dark mode.</p>')
 +at(480,506,150,im('images/avatar-1024.png','width:146px;border-radius:50%'))+at(480,676,440,'<h3>Profile picture</h3><p class="mut sm">Has room for a round crop.</p>')
 +at(944,232,560,post)+at(944,676,560,'<h3>Link preview</h3><p class="mut sm">Shows when someone shares getfolyu.xyz. Covers for X and LinkedIn follow the same layout.</p>'))

# 19 files
FL=[('logo','Every version of the wordmark, tagline and symbol, as SVG and PNG. Drag the SVGs into Figma to edit them.'),
('web','Favicon, Apple icon and link preview, named for Next.js. Copy them into the app folder.'),
('folyu-tokens.css','Colours, type and corners for Tailwind and shadcn/ui. Paste into globals.css before building any screen.'),
('dial-demo.html','The dial working, to show how it should move. Open it in a browser.'),
('images','App icon, profile picture, X and LinkedIn covers, and a header for our own emails.'),
('fonts','Hanken Grotesk and Newsreader. Both are open source and free for commercial use.'),
('source','The scripts that draw the logo and this guide.')]
pg(big(1330,900,300,c['paper'],c['paper'],c['pale'])+at(96,84,1000,'<h2>What’s in the folder</h2>')
 +at(96,214,900,'<table>'+''.join(f'<tr style="--line:#3C5A32"><td style="width:270px;padding:14px 0"><h3 style="font-size:23px">{a}</h3></td><td style="padding:14px 0;color:#DDE6D2;font-size:21px">{b}</td></tr>' for a,b in FL)+'</table>'),'deep',False)
html='<!doctype html><meta charset="utf-8"><title>Folyu brand guidelines</title><style>'+CSS+'</style>'+''.join(PG)
only=[int(a) for a in sys.argv[1:] if a.isdigit()]
if only:
    html2='<!doctype html><meta charset="utf-8"><style>'+CSS+'body{display:grid;grid-template-columns:1fr 1fr;width:3200px;gap:20px;background:#777}</style>'+''.join(PG[i-1] for i in only)
    rws=(len(only)+1)//2; print(shoot(html2,str(Path(tempfile.gettempdir())/'preview.png'),3220,rws*900+(rws-1)*20,.62))
else:
    import pymupdf,os
    out=ROOT+'/folyu-brand-guidelines.pdf'; print(len(PG),shoot(html,str(Path(tempfile.gettempdir())/'g.pdf'),1600,900,pdf=True))
    d=pymupdf.open(Path(tempfile.gettempdir())/'g.pdf')
    for q in d: h_=q.mediabox.height; q.set_mediabox(pymupdf.Rect(0,h_-675,1200,h_))
    d.set_metadata({'title':'Folyu brand guidelines','author':'Folyu'}); d.save(out,garbage=4,deflate=True)
