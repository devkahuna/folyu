"""shared drawing helpers + css for the guidelines and images"""
from brand import *
from pathlib import Path
import tempfile
def wm(px,i=c['ink'],o=c['green'],st=''): return f'<svg class="wm" style="width:{px}px;height:{px*H/W:.1f}px;{st}" viewBox="0 0 {n(W)} {n(H)}">{WM(i,o)}</svg>'
def lock(px,i=c['ink'],o=c['green'],t=c['ink'],st=''):
    vb,b=taglock(i,o,t); return f'<svg style="width:{px}px;height:{px*vb[3]/vb[2]:.1f}px;{st}" viewBox="0 0 {n(vb[2])} {n(vb[3])}">{b}</svg>'
def dl(px,val=1,dk=c['green'],on=c['ink'],off=c['rest'],st=''):
    x,y,w,h=SB; return f'<svg class="dl" style="width:{px}px;height:{px*h/w:.1f}px;{st}" viewBox="{n(x)} {n(y)} {n(w)} {n(h)}">{sym(dk,on,off,val)}</svg>'
def dl1(px,col): x,y,w,h=SB; return f'<svg style="width:{px}px;height:{px*h/w:.1f}px" viewBox="{n(x)} {n(y)} {n(w)} {n(h)}">{sym1(col)}</svg>'
def sm(px,col=c['green']): return f'<svg style="width:{px}px;height:{px}px" viewBox="-100 -100 200 200">{P(small(),col)}</svg>'
def big(cx,cy,R,dk,on,off,val=1,vb=(0,0,1600,900),extra=''):
    """dial drawn in page coordinates"""
    a=stops()[val]; pts=[(cx+SD*R*math.sin(math.radians(t)),cy-SD*R*math.cos(math.radians(t))) for t in stops()]
    return f'<svg class="big" viewBox="{vb[0]} {vb[1]} {vb[2]} {vb[3]}">{P(dial(cx,cy,R,a),dk)}'+''.join(Ci(x,y,SR*R,on if k==val else off) for k,(x,y) in enumerate(pts))+extra+'</svg>'
def appicon(px,rx=.225): vb,b=tile(0,c['deep'],APP,rx=rx); return f'<svg style="width:{px}px;height:{px}px" viewBox="{" ".join(n(v) for v in vb)}">{b}</svg>'
FONT=f"@font-face{{font-family:HK;src:url('{Path(ROOT,'fonts','HankenGrotesk[wght].ttf').as_uri()}');font-weight:100 900}}@font-face{{font-family:NR;src:url('{Path(ROOT,'fonts','Newsreader[opsz,wght].ttf').as_uri()}');font-weight:200 800}}"
VARS=':root{'+''.join(f'--{k}:{v};' for k,v in c.items())+'}'
def shoot(html,path,w,h,scale=1,pdf=False):
    from playwright.sync_api import sync_playwright
    t=Path(tempfile.gettempdir())/'_folyu.html'; t.write_text(html,encoding='utf8')
    with sync_playwright() as p:
        b=p.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files']); pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=scale); pg.goto(t.as_uri()); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(500)
        if pdf: pg.pdf(path=path,width=f'{w}px',height=f'{h}px',print_background=True,margin=dict(top='0',right='0',bottom='0',left='0'))
        else: pg.screenshot(path=path,full_page=False)
        r=pg.evaluate('''()=>[...document.querySelectorAll('.pg')].map((p,i)=>{const R=p.getBoundingClientRect();const o=[...p.querySelectorAll('h1,h2,h3,p,span,td,li,b,div.t')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>R.right+1||r.bottom>R.bottom+1||r.left<R.left-1)}).slice(0,4).map(e=>e.textContent.slice(0,40));return o.length?[i+1,o]:null}).filter(Boolean)'''); b.close(); return r
