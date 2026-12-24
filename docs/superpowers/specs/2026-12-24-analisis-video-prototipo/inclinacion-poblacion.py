# Inclinación al paralelo según las proporciones de cada persona de ANSUR II.
# python3 inclinacion-poblacion.py <carpeta con MALE.csv y FEMALE.csv de https://www.openlab.psu.edu/ansur2/>
import csv,math,statistics as st,sys
P=sys.argv[1].rstrip('/')+'/'
rad=math.radians
def lean(H,mass,tibia,femur,trunk_c7,foot,ankle_back,ankle=30,bar=100,low=False,below=5,heel=0.0):
    # x=0 tobillo; medio pie = mitad del pie contada desde el talón
    mid=foot*0.5-ankle_back; tilt=ankle+math.degrees(math.asin(heel/(0.6*foot)))
    kx=tibia*math.sin(rad(tilt)); hx=kx-femur*math.cos(rad(below)); along=trunk_c7-(0.11 if low else 0.04); back=0.075 if low else 0.055
    m=mass*(0.0866+0.2832+0.6028)+bar
    def f(t): s,c=math.sin(t),math.cos(t); return (bar*(hx+along*s-back*c)+mass*(0.0866*kx*0.56+0.2832*(kx+(hx-kx)*0.57)+0.6028*(hx+trunk_c7*0.55*s)))/m-mid
    a,b=0.0,rad(88)
    if f(b)<0: return None
    for _ in range(45):
        q=(a+b)/2
        if f(q)>0: b=q
        else: a=q
    return math.degrees(a)
for s in ('MALE','FEMALE'):
    rows=list(csv.DictReader(open(P+s+'.csv',encoding='latin-1'))); c={k.lower():k for k in rows[0]}; g=lambda r,k: float(r[c[k]])/1000
    def one(r,**k):
        H=g(r,'stature'); mass=float(r[c['weightkg']])/10; return lean(H,mass,g(r,'lateralfemoralepicondyleheight')-g(r,'lateralmalleolusheight'),g(r,'trochanterionheight')-g(r,'lateralfemoralepicondyleheight'),g(r,'cervicaleheight')-g(r,'trochanterionheight'),g(r,'footlength'),0.27*g(r,'footlength'),**k)
    def pct(v): v=sorted(x for x in v if x is not None); n=len(v); return [round(v[int(n*q)],1) for q in (.05,.25,.5,.75,.95)]
    print(s); base=[one(r,bar=100 if s=='MALE' else 60) for r in rows]; print('  tobillo 30°, barra alta  p5/25/50/75/95:',pct(base))
    print('  barra baja             ',pct([one(r,bar=100 if s=='MALE' else 60,low=True) for r in rows]))
    for a in (20,25,35,40): print(f'  tobillo {a}°            ',pct([one(r,bar=100 if s=='MALE' else 60,ankle=a) for r in rows]))
    print('  talón 2 cm             ',pct([one(r,bar=100 if s=='MALE' else 60,heel=.02) for r in rows]))
    # ¿con qué medida casera se predice mejor?
    ok=[(b,r) for b,r in zip(base,rows) if b]; ys=[b for b,_ in ok]
    def corr(k):
        xs=[k(r) for _,r in ok]; mx,my=st.mean(xs),st.mean(ys); return sum((x-mx)*(y-my) for x,y in zip(xs,ys))/math.sqrt(sum((x-mx)**2 for x in xs)*sum((y-my)**2 for y in ys))
    H=lambda r:g(r,'stature')
    for n,k in {'glúteo-rodilla / estatura':lambda r:g(r,'buttockkneelength')/H(r),'altura sentado / estatura':lambda r:g(r,'sittingheight')/H(r),'glúteo-rodilla / altura sentado':lambda r:g(r,'buttockkneelength')/g(r,'sittingheight'),'(glúteo-rodilla − altura rodilla) / altura sentado':lambda r:(g(r,'buttockkneelength')-g(r,'kneeheightsitting'))/g(r,'sittingheight'),'fémur real / torso real':lambda r:(g(r,'trochanterionheight')-g(r,'lateralfemoralepicondyleheight'))/(g(r,'cervicaleheight')-g(r,'trochanterionheight'))}.items(): print(f'   r con {n}: {corr(k):.2f}')
