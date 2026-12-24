"""Folyu logo geometry. Pure arithmetic: rectangles, one circle radius, one angle (30 deg). y grows downward; baseline y=BL."""
import math
T=math.tan(math.radians(30)); S30=math.sin(math.radians(30)); C30=math.cos(math.radians(30))
def n(v): 
    s=f'{v:.2f}'.rstrip('0').rstrip('.'); return '0' if s in('-0','') else s
def rounded(pts,r=6,closed=True,radii=None):
    """rounded polygon -> path d. every corner gets a true circular fillet of radius r (radii[i] overrides)."""
    N=len(pts); out=[]
    for i in range(N):
        p0,p1,p2=pts[i-1],pts[i],pts[(i+1)%N]; rr=(radii or {}).get(i,r)
        a=(p0[0]-p1[0],p0[1]-p1[1]); b=(p2[0]-p1[0],p2[1]-p1[1]); la=math.hypot(*a); lb=math.hypot(*b); a=(a[0]/la,a[1]/la); b=(b[0]/lb,b[1]/lb)
        th=math.acos(max(-1,min(1,a[0]*b[0]+a[1]*b[1]))); off=rr/math.tan(th/2) if rr else 0
        s=(p1[0]+a[0]*off,p1[1]+a[1]*off); e=(p1[0]+b[0]*off,p1[1]+b[1]*off); sweep=1 if (a[0]*b[1]-a[1]*b[0])<0 else 0
        out.append((s,e,rr,sweep))
    d=f'M{n(out[0][1][0])} {n(out[0][1][1])}'
    for s,e,rr,sw in out[1:]+out[:1]:
        d+=f'L{n(s[0])} {n(s[1])}'
        if rr: d+=f'A{n(rr)} {n(rr)} 0 0 {sw} {n(e[0])} {n(e[1])}'
    return d+'Z'
def capsule(cx,cy,ang,r0,r1,w):
    """pointer slot, wound anticlockwise so it reads as a hole under nonzero fill"""
    a=math.radians(ang); ux,uy=math.sin(a),-math.cos(a); px,py=math.cos(a),math.sin(a); h=w/2
    A=(cx+ux*(r0+h),cy+uy*(r0+h)); B=(cx+ux*(r1-h),cy+uy*(r1-h))
    P=lambda c,s:(c[0]+px*h*s,c[1]+py*h*s)
    a1,b1,b2,a2=P(A,1),P(B,1),P(B,-1),P(A,-1)
    return f'M{n(a1[0])} {n(a1[1])}L{n(b1[0])} {n(b1[1])}A{n(h)} {n(h)} 0 0 0 {n(b2[0])} {n(b2[1])}L{n(a2[0])} {n(a2[1])}A{n(h)} {n(h)} 0 0 0 {n(a1[0])} {n(a1[1])}Z'
def circle(cx,cy,r): return f'M{n(cx)} {n(cy-r)}A{n(r)} {n(r)} 0 1 1 {n(cx)} {n(cy+r)}A{n(r)} {n(r)} 0 1 1 {n(cx)} {n(cy-r)}Z'
def dial(cx,cy,R,ang=30,w=.20,r0=.09,r1=.80): return circle(cx,cy,R)+capsule(cx,cy,ang,r0*R,r1*R,w*R)
# ---- wordmark
ST=112; BAR=100; XH=500; CAP=700; ASC=724; DS=200; R=262; OV=12; ARM=452; GAP=52; TT=125
def wordmark(BL=ASC,g_ol=60,g_ly=32,g_yu=26,yW=580,soft=6,ang=30,x0=0):
    Y=lambda v:BL+v
    G={}
    cx=x0+676; cy=Y(-XH/2); Rg=R+GAP; ta,tb=-405,-308
    dx=lambda y: math.sqrt(Rg*Rg-(y+XH/2)**2); xa=cx-dx(ta); xb=cx-dx(tb)
    s=soft
    # F : straight runs with fillets; the middle arm ends on a circle concentric with the dial
    def f(x,y): return f'{n(x)} {n(Y(y))}'
    A=x0
    # fillet the two arc corners with short quadratics
    ka=(xa-s,ta); a_in=(cx-dx(ta+s),ta+s); b_in=(cx-dx(tb-s),tb-s)
    G['F']=(f'M{f(A+s,-CAP)}L{f(A+ARM-s,-CAP)}A{s} {s} 0 0 1 {f(A+ARM,-CAP+s)}L{f(A+ARM,-CAP+BAR-s)}A{s} {s} 0 0 1 {f(A+ARM-s,-CAP+BAR)}'
            f'L{f(A+ST,-CAP+BAR)}L{f(A+ST,ta)}L{f(*ka)}Q{f(xa,ta)} {f(*a_in)}A{n(Rg)} {n(Rg)} 0 0 0 {f(*b_in)}Q{f(xb,tb)} {f(xb-s,tb)}'
            f'L{f(A+ST,tb)}L{f(A+ST,-s)}A{s} {s} 0 0 1 {f(A+ST-s,0)}L{f(A+s,0)}A{s} {s} 0 0 1 {f(A,-s)}L{f(A,-CAP+s)}A{s} {s} 0 0 1 {f(A+s,-CAP)}Z')
    G['o']=dial(cx,cy,R,ang,w=GAP/R)
    xl=cx+R+g_ol; G['l']=rounded([(xl,Y(-ASC)),(xl+ST,Y(-ASC)),(xl+ST,Y(0)),(xl,Y(0))],s)
    a=xl+ST+g_ly; b=a+yW
    v1=(yW-2*TT)/(2*T)-XH; j=(yW-TT)/(2*T)-XH
    G['y']=rounded([(a,Y(-XH)),(a+TT,Y(-XH)),(a+yW/2,Y(v1)),(b-TT,Y(-XH)),(b,Y(-XH)),(b-(XH+DS)*T,Y(DS)),(b-TT-(XH+DS)*T,Y(DS)),(a+(yW-TT)/2,Y(j))],s,radii={2:0,7:0})
    u=b+g_yu; W=2*R; ry=R-(BAR+4); rx=R-ST; yc=-XH/2
    G['u']=(f'M{f(u+s,-XH)}L{f(u+ST-s,-XH)}A{s} {s} 0 0 1 {f(u+ST,-XH+s)}L{f(u+ST,yc)}A{n(rx)} {n(ry)} 0 0 0 {f(u+W-ST,yc)}L{f(u+W-ST,-XH+s)}A{s} {s} 0 0 1 {f(u+W-ST+s,-XH)}'
            f'L{f(u+W-s,-XH)}A{s} {s} 0 0 1 {f(u+W,-XH+s)}L{f(u+W,yc)}A{R} {R} 0 0 1 {f(u,yc)}L{f(u,-XH+s)}A{s} {s} 0 0 1 {f(u+s,-XH)}Z')
    G['w']=u+W; G['h']=ASC+DS; G['cx']=cx; G['cy']=cy; G['yl']=(a,b); G['ux']=u
    return G
# ---- symbol: quarter-turn arc from -15 to 75 degrees, any number of stops
A0,A1=-15,75; SD=1.48; SR=.17
def stops(nst=3): return [A0+(A1-A0)*i/(nst-1) for i in range(nst)] if nst>1 else [30]
def symbol(R=100,nst=3,val=1,sr=SR,sd=SD,**k):
    ang=stops(nst)[val]; k.setdefault('w',.20); pts=[(sd*R*math.sin(math.radians(t)),-sd*R*math.cos(math.radians(t))) for t in stops(nst)]
    return dial(0,0,R,ang,**k),[(x,y,sr*R) for x,y in pts]
def sym_box(R=100,sr=SR,sd=SD):
    _,p=symbol(R); xs=[-R]+[x+r for x,y,r in p]; ys=[R]+[y-r for x,y,r in p]; return (-R,min(ys),max(xs)+R,R-min(ys))
C=dict(paper='#F3F0E7',ink='#171E15',green='#2C6617',deep='#1D3A14',pale='#B8D6A4',wash='#E3EED9',muted='#5D6358',line='#D9D6CA',rest='#C1BEB1',red='#9D2E1C',redwash='#FBE8E3',hover='#235511',white='#FFFFFF')
SMALL=dict(w=.29,r0=0,r1=.80)   # knob under 32 px: wider, longer pointer, no stops
def small(R=100): return dial(0,0,R,30,**SMALL)
