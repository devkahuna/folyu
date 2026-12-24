"""Folyu logo files. Run: pip install fonttools uharfbuzz brotli playwright pillow pymupdf; python3 -m playwright install chromium-headless-shell; python3 brand.py; python3 images.py; python3 dial_demo.py; python3 guidelines.py"""
import os,io,math
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from geo import *
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
HK=f'{ROOT}/fonts/HankenGrotesk[wght].ttf'
_f={}
def _font(w):
    if w not in _f:
        t=instantiateVariableFont(TTFont(HK),{'wght':w}); b=io.BytesIO(); t.save(b); _f[w]=(t,hb.Font(hb.Face(b.getvalue())),t.getGlyphSet(),t.getGlyphOrder())
    return _f[w]
def text(s,size,x,y,w=500,track=0):
    """text -> outlined path, kerned; returns (d, end_x)"""
    t,hf,gs,order=_font(w); k=size/t['head'].unitsPerEm; b=hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(hf,b,{'kern':True}); out=''
    for i,p in zip(b.glyph_infos,b.glyph_positions):
        pen=SVGPathPen(gs,ntos=lambda v:n(v)); gs[order[i.codepoint]].draw(TransformPen(pen,(k,0,0,-k,x+p.x_offset*k,y-p.y_offset*k))); out+=pen.getCommands(); x+=p.x_advance*k+track*size
    return out,x-track*size
G=wordmark(); W,H=G['w'],G['h']; LET=G['F']+G['l']+G['y']+G['u']
P=lambda d,c:f'<path fill="{c}" d="{d}"/>'
Ci=lambda x,y,r,c:f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{c}"/>'
def svg(vb,body,title='Folyu',w=None): x,y,a,b=vb; return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{n(x)} {n(y)} {n(a)} {n(b)}" width="{n(w or a)}" height="{n((w or a)*b/a)}" role="img" aria-label="{title}"><title>{title}</title>{body}</svg>'
# ---- wordmark
WM=lambda i,o:P(LET,i)+P(G['o'],o)
# ---- wordmark + tagline: two lines, first line's capital meets the x-height, second line sits on the baseline
TAG=('Invoice follow-ups','you approve')
def taglock(i,o,t,gap=250,wt=480):
    cap=_font(wt)[0]['OS/2'].sCapHeight/_font(wt)[0]['head'].unitsPerEm; size=XH/(cap+1.2); X=W+gap
    a,x1=text(TAG[0],size,X,ASC-1.2*size,wt,-.012); b,x2=text(TAG[1],size,X,ASC,wt,-.012); return (0,0,max(x1,x2),H),WM(i,o)+P(a+b,t)
# ---- symbol
def sym(dk,on,off,val=1,R=100,nst=3): 
    d_,p=symbol(R,nst,val); return P(d_,dk)+''.join(Ci(x,y,r,on if i==val else off) for i,(x,y,r) in enumerate(p))
def sym1(c,R=100):
    """one colour: the set stop is solid, the others are rings"""
    d_,p=symbol(R); out=d_
    for i,(x,y,r) in enumerate(p):
        out+=circle(x,y,r)
        if i!=1: q=r*.56; out+=f'M{n(x)} {n(y-q)}A{n(q)} {n(q)} 0 1 0 {n(x)} {n(y+q)}A{n(q)} {n(q)} 0 1 0 {n(x)} {n(y-q)}Z'
    return P(out,c)
SB=sym_box()
def tile(px,bg,body,box=SB,pad=.20,rx=0,shift=(0,0)):
    x,y,w,h=box; s=max(w,h)*(1+2*pad); X=x+w/2-s/2+shift[0]*s; Y=y+h/2-s/2+shift[1]*s
    return (X,Y,s,s),f'<rect x="{n(X)}" y="{n(Y)}" width="{n(s)}" height="{n(s)}" rx="{n(rx*s)}" fill="{bg}"/>'+body
c=C
APP=sym(c['paper'],c['paper'],c['pale'])
FILES={
 'folyu-wordmark':((0,0,W,H),WM(c['ink'],c['green'])),'folyu-wordmark-reversed':((0,0,W,H),WM(c['paper'],c['pale'])),
 'folyu-wordmark-ink':((0,0,W,H),WM(c['ink'],c['ink'])),'folyu-wordmark-white':((0,0,W,H),WM('#FFFFFF','#FFFFFF')),
 'folyu-tagline':taglock(c['ink'],c['green'],c['ink']),'folyu-tagline-reversed':taglock(c['paper'],c['pale'],c['paper']),
 'folyu-symbol':(SB,sym(c['green'],c['ink'],c['rest'])),'folyu-symbol-reversed':(SB,sym(c['paper'],c['paper'],c['pale'])),
 'folyu-symbol-ink':(SB,sym1(c['ink'])),'folyu-symbol-white':(SB,sym1('#FFFFFF')),
 'folyu-symbol-small':((-100,-100,200,200),P(small(),c['green'])),'folyu-symbol-small-reversed':((-100,-100,200,200),P(small(),c['pale'])),
}
if __name__=='__main__':
    from playwright.sync_api import sync_playwright
    from PIL import Image
    for k,(vb,b) in FILES.items(): open(f'{ROOT}/logo/svg/{k}.svg','w').write(svg(vb,b))
    # favicon: knob only, fills the box; turns pale on dark browser tabs
    fav=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -100 200 200"><style>path{{fill:{c["green"]}}}@media(prefers-color-scheme:dark){{path{{fill:{c["pale"]}}}}}</style><path d="{small()}"/></svg>'
    open(f'{ROOT}/web/icon.svg','w').write(fav)
    with sync_playwright() as p:
        br=p.chromium.launch(args=['--no-sandbox'])
        def shot(vb,body,w,path,h=None):
            h=h or round(w*vb[3]/vb[2]); pg=br.new_page(viewport={'width':w,'height':h}); pg.set_content(f'<style>*{{margin:0}}svg{{display:block;width:{w}px;height:{h}px}}</style>'+svg(vb,body)); pg.screenshot(path=path,omit_background=True); pg.close()
        for k,(vb,b) in FILES.items(): shot(vb,b,2400 if 'wordmark' in k or 'tagline' in k else 1024,f'{ROOT}/logo/png/{k}.png')
        # filled pointer so the favicon reads on any tab colour
        fb=Ci(0,0,99,c['green'])+P(capsule(0,0,30,0,80,29),c['paper'])
        ims=[]
        for z in (16,32,48): shot((-100,-100,200,200),fb,z,f'/tmp/f{z}.png'); ims.append(Image.open(f'/tmp/f{z}.png').convert('RGBA'))
        ims[-1].save(f'{ROOT}/web/favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=ims[:-1])
        shot(*tile(0,c['deep'],APP),180,f'{ROOT}/web/apple-icon.png')
        shot(*tile(0,c['deep'],APP,pad=.20),1024,f'{ROOT}/images/app-icon-1024.png')
        shot(*tile(0,c['deep'],APP,pad=.36),1024,f'{ROOT}/images/avatar-1024.png')
        br.close()
    print({k:len(svg(*v)) for k,v in FILES.items()})
