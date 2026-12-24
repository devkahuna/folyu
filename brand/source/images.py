"""link preview, social covers and the email header"""
from kit import *
import shutil
def page(w,h,body,bg=c['deep']): return f'<!doctype html><meta charset=utf8><style>{FONT}{VARS}*{{margin:0;box-sizing:border-box}}body{{width:{w}px;height:{h}px;background:{bg};color:{c["paper"]};font-family:HK;position:relative;overflow:hidden}}svg{{display:block;position:absolute}}.big{{inset:0;width:{w}px;height:{h}px}}h1{{position:absolute;font-weight:560;letter-spacing:-.034em;line-height:1.03;white-space:nowrap}}</style>'+body
def dialbg(w,h,cx,cy,R): return big(cx,cy,R,c['paper'],c['paper'],c['pale'],vb=(0,0,w,h))
if __name__=='__main__':
    shoot(page(1200,630,dialbg(1200,630,812,566,226)+wm(236,c['paper'],c['pale'],'left:72px;top:66px')+'<h1 style="left:70px;bottom:66px;font-size:60px">Invoice follow-ups<br>you approve</h1>'),f'{ROOT}/images/link-preview.png',1200,630)
    shutil.copy(f'{ROOT}/images/link-preview.png',f'{ROOT}/web/opengraph-image.png'); open(f'{ROOT}/web/opengraph-image.alt.txt','w').write('Folyu. Invoice follow-ups you approve.')
    shoot(page(1500,500,dialbg(1500,500,1090,470,230)+wm(270,c['paper'],c['pale'],'left:96px;top:92px')+'<h1 style="left:470px;top:96px;font-size:44px">Invoice follow-ups<br>you approve</h1>'),f'{ROOT}/images/cover-x-1500x500.png',1500,500)
    shoot(page(1128,191,dialbg(1128,191,905,190,92)+'<h1 style="left:300px;top:46px;font-size:40px">Invoice follow-ups<br>you approve</h1>'),f'{ROOT}/images/cover-linkedin-1128x191.png',1128,191,scale=2)
    shoot(page(600,88,wm(118,c['paper'],c['pale'],'left:32px;top:22px')),f'{ROOT}/images/email-header-1200x176.png',600,88,scale=2)
