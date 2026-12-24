"""writes ../dial-demo.html, one self-contained file"""
from kit import *
import base64,subprocess
def face(name,src,chars):
    out='/tmp/_s.woff2'; subprocess.run(['pyftsubset',src,f'--text={chars}','--flavor=woff2',f'--output-file={out}','--layout-features=*'],check=True); return f"@font-face{{font-family:{name};src:url(data:font/woff2;base64,{base64.b64encode(open(out,'rb').read()).decode()}) format('woff2');font-weight:100 900}}"
R0=200; cx,cy=300,366; VB=(0,0,690,580)
pts=[(cx+SD*R0*math.sin(math.radians(t)),cy-SD*R0*math.cos(math.radians(t))) for t in stops()]
pc=lambda x,y:f'left:{x/VB[2]*100:.3f}%;top:{y/VB[3]*100:.3f}%'
rs=SR*R0
names=['VIP','Standard','Auto']
lab=''.join(f'<label class="lb" for="d{i}" style="{pc(x+(-1 if i==0 else 1)*(rs+10),y)};transform:translate({"-100%" if i==0 else "0"},-50%)">{names[i]}</label>' for i,(x,y) in enumerate(pts))
html=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Folyu, the dial in motion</title><style>
{face('HK',HK,''.join(map(chr,range(32,127)))+'’')}
:root{{--paper:{c['paper']};--ink:{c['ink']};--green:{c['green']};--rest:{c['rest']};--muted:{c['muted']};--line:{c['line']}}}
*{{box-sizing:border-box;margin:0}}body{{background:var(--paper);color:var(--ink);font:400 18px/1.45 HK,system-ui,sans-serif;min-height:100vh;display:flex;flex-direction:column;padding:clamp(20px,4vw,56px)}}
header svg{{width:112px;height:auto;display:block}}
main{{flex:1;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(300px,1fr);gap:clamp(24px,5vw,80px);align-items:center;max-width:1240px;width:100%;margin:0 auto}}
fieldset{{border:0;padding:0;position:relative;min-width:0;user-select:none;-webkit-user-select:none}}fieldset svg{{display:block;width:100%;height:auto;overflow:visible}}
.sr{{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}}
.knob{{transform-origin:{cx}px {cy}px;transform:rotate(var(--a));transition:transform .22s cubic-bezier(.3,0,.1,1);cursor:grab;touch-action:none}}.drag .knob{{transition:none;cursor:grabbing}}
.stop{{fill:var(--rest);cursor:pointer;transition:fill .12s linear .1s}}.stop.on{{fill:var(--ink)}}
.lb{{position:absolute;font-size:clamp(15px,1.9vw,24px);line-height:1.2;color:var(--muted);cursor:pointer;padding:6px 0;white-space:nowrap}}.lb.on{{color:var(--ink);font-weight:600}}
.ring{{fill:none;stroke:var(--ink);stroke-width:4;opacity:0}}fieldset:has(input:focus-visible) .ring{{opacity:1}}
h1{{font-size:clamp(34px,4.6vw,60px);line-height:1.05;font-weight:560;letter-spacing:-.032em}}.d{{margin-top:12px;min-height:4.4em;max-width:25em}}
dl{{border-top:1px solid var(--line)}}dl div{{display:flex;justify-content:space-between;gap:20px;padding:12px 0;border-bottom:1px solid var(--line);font-size:20px}}dd{{margin:0;color:var(--muted)}}
dt:nth-of-type(1){{}}.w0{{font-weight:350}}.w1{{font-weight:500}}.w2{{font-weight:680}}.w3{{font-weight:850}}
footer{{color:var(--muted);font-size:16px;margin-top:28px}}
@media(max-width:820px){{main{{grid-template-columns:1fr;gap:20px;margin-top:20px}}fieldset{{max-width:520px}}.d{{min-height:0;margin-bottom:18px}}}}
@media(prefers-reduced-motion:reduce){{.knob,.stop{{transition:none}}}}
</style></head><body>
<header><svg viewBox="0 0 {n(W)} {n(H)}" role="img" aria-label="Folyu">{WM(c['ink'],c['green'])}</svg></header>
<main><fieldset style="--a:30deg"><legend class="sr">How much may go out without you?</legend>
{''.join(f'<input class="sr" type="radio" name="dial" id="d{i}" value="{i}"{" checked" if i==1 else ""}>' for i in range(3))}
<svg viewBox="{VB[0]} {VB[1]} {VB[2]} {VB[3]}" aria-hidden="true"><circle class="ring" cx="{cx}" cy="{cy}" r="{R0+9}"/><path class="knob" fill="{c['green']}" d="{dial(cx,cy,R0,0)}"/>{''.join(f'<circle class="stop" data-i="{i}" cx="{n(x)}" cy="{n(y)}" r="{n(rs)}"/>' for i,(x,y) in enumerate(pts))}</svg>{lab}</fieldset>
<section aria-live="polite"><h1 id="t"></h1><p class="d" id="p"></p><dl><div><dt class="w0">First nudge</dt><dd></dd></div><div><dt class="w1">Follow-up</dt><dd></dd></div><div><dt class="w2">Firm</dt><dd></dd></div><div><dt class="w3">Final</dt><dd></dd></div></dl></section></main>
<footer>Click a setting, drag the dial or use the arrow keys. It turns in 220 ms and stops without a bounce.</footer>
<script>
const A=[-15,30,75],T=[['VIP','Every message waits for you.',[0,0,0,0]],['Standard','First nudges can go out on their own once you have approved three like them. Everything else waits for you.',[1,0,0,0]],['Auto','Early messages go out on their own. Firm, final and large ones still wait for you.',[1,1,0,0]]];
const f=document.querySelector('fieldset'),k=f.querySelector('.knob'),s=f.querySelector('svg'),r=[...f.querySelectorAll('input')],q=(x)=>[...document.querySelectorAll(x)];
function set(i){{r[i].checked=true;f.style.setProperty('--a',A[i]+'deg');q('.stop').forEach((e,j)=>e.classList.toggle('on',j==i));q('.lb').forEach((e,j)=>e.classList.toggle('on',j==i));t.textContent=T[i][0];p.textContent=T[i][1];q('dd').forEach((e,j)=>e.textContent=T[i][2][j]?'goes out':'waits for you')}}
const t=document.getElementById('t'),p=document.getElementById('p');
r.forEach((e,i)=>e.addEventListener('change',()=>set(i)));q('.stop').forEach((e,i)=>e.addEventListener('click',()=>{{set(i);r[i].focus({{preventScroll:true}})}}));
const ang=e=>{{const b=s.getBoundingClientRect(),x=e.clientX-b.left-b.width*{cx/VB[2]:.5f},y=e.clientY-b.top-b.height*{cy/VB[3]:.5f};return Math.atan2(x,-y)*180/Math.PI}};
let on=0,st=0,mv=0,cur=30;
k.addEventListener('pointerdown',e=>{{on=1;mv=0;cur=A[r.findIndex(z=>z.checked)];st=ang(e)-cur;k.setPointerCapture(e.pointerId);f.classList.add('drag')}});
k.addEventListener('pointermove',e=>{{if(!on)return;let a=ang(e)-st;a=((a+180)%360+360)%360-180;a=Math.max(-15,Math.min(75,a));if(Math.abs(a-cur)>1)mv=1;cur=a;f.style.setProperty('--a',a+'deg')}});
const up=()=>{{if(!on)return;on=0;f.classList.remove('drag');let i=A.reduce((b,v,j)=>Math.abs(v-cur)<Math.abs(A[b]-cur)?j:b,0);if(!mv)i=(r.findIndex(z=>z.checked)+1)%3;set(i);r[i].focus({{preventScroll:true}})}};
k.addEventListener('pointerup',up);k.addEventListener('pointercancel',up);set(1);
</script></body></html>'''
open(ROOT+'/dial-demo.html','w',encoding='utf8').write(html); print(len(html)//1024,'KB')
