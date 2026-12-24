# Espalda al arrancar el peso muerto convencional según las proporciones de ANSUR II.
# python3 peso-muerto-poblacion.py <carpeta con MALE.csv y FEMALE.csv>
import csv,math,statistics as st,sys
P=sys.argv[1].rstrip('/')+'/'
def start(tibia,femur,trunk,arm,foot,ankle_h,front=0.05,shin=0.055,bar_h=0.225):
    xb=foot*0.5-0.27*foot; sh=(xb+front,bar_h+math.sqrt(arm*arm-front*front)); d=math.atan2(xb-shin,bar_h-ankle_h); kn=(tibia*math.sin(d),ankle_h+tibia*math.cos(d))
    dx,dy=sh[0]-kn[0],sh[1]-kn[1]; D=math.hypot(dx,dy)
    if D>femur+trunk or D<abs(femur-trunk): return None
    a=(femur**2-trunk**2+D*D)/(2*D); h=math.sqrt(max(0,femur**2-a*a)); mx,my=kn[0]+a*dx/D,kn[1]+a*dy/D
    hip=min([(mx+h*dy/D,my-h*dx/D),(mx-h*dy/D,my+h*dx/D)],key=lambda p:p[0]) # la cadera va atrás
    return math.degrees(math.atan2(sh[1]-hip[1],sh[0]-hip[0])),hip[1]-kn[1]
for s in ('MALE','FEMALE'):
    rows=list(csv.DictReader(open(P+s+'.csv',encoding='latin-1'))); c={k.lower():k for k in rows[0]}; g=lambda r,k: float(r[c[k]])/1000
    out=[];X={k:[] for k in ('brazo/torso','fémur/torso','agarre/estatura','fémur+tibia/torso')}
    for r in rows:
        ank=g(r,'lateralmalleolusheight'); tib=g(r,'lateralfemoralepicondyleheight')-ank; fem=g(r,'trochanterionheight')-g(r,'lateralfemoralepicondyleheight'); tr=g(r,'acromialheight')-g(r,'trochanterionheight'); arm=g(r,'acromialheight')-g(r,'wristheight')+0.075
        o=start(tib,fem,tr,arm,g(r,'footlength'),ank)
        if o: out.append(o); X['brazo/torso'].append(arm/tr); X['fémur/torso'].append(fem/tr); X['agarre/estatura'].append((g(r,'wristheight')-0.075)/g(r,'stature')); X['fémur+tibia/torso'].append((fem+tib)/tr)
    pct=lambda v:[round(sorted(v)[int(len(v)*q)],1) for q in (.05,.25,.5,.75,.95)]
    y=[o[0] for o in out]; print(s,len(out),'espalda sobre la horizontal p5/25/50/75/95:',pct(y),'| cadera sobre la rodilla (cm):',pct([o[1]*100 for o in out]))
    for k,xs in X.items():
        mx,my=st.mean(xs),st.mean(y); print('   r con',k,round(sum((a-mx)*(b-my) for a,b in zip(xs,y))/math.sqrt(sum((a-mx)**2 for a in xs)*sum((b-my)**2 for b in y)),2))
