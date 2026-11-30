# Ilustrasi banner halaman modul (Pengaturan, Karyawan, SDM, dll.) bergaya 3D lembut sama dengan scripts/event-art.
# Jalankan: python3 gen.py  → *.svg ; lalu render.mjs → out/*.png, lalu dipotong & diubah ke public/modul/*.webp (lihat README di render.mjs)
import math, os
HERE=os.path.dirname(os.path.abspath(__file__))
D=open(os.path.join(HERE,'..','event-art','defs.svg')).read()
def svg(body,w=640,h=440): return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{D}{body}</svg>'
def platform(cx=320,cy=372,rx=262,ry=40):
    return (f'<ellipse cx="{cx}" cy="{cy+10}" rx="{rx}" ry="{ry}" fill="#2f8a52"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="url(#rPlat)"/>'
            f'<ellipse cx="{cx-rx*.25}" cy="{cy-ry*.35}" rx="{rx*.45}" ry="{ry*.25}" fill="#fff" opacity=".18"/>')
def bush(cx,cy,s=1):
    return ''.join(f'<circle cx="{cx+dx*s}" cy="{cy+dy*s}" r="{rr*s}" fill="url(#rGreen)"/>' for dx,dy,rr in [(-14,4,14),(10,2,16),(-2,-10,15)])
def spark(x,y,s=1,c='#f6c443'):
    return f'<path d="M{x} {y-14*s} Q{x+2*s} {y-2*s} {x+14*s} {y} Q{x+2*s} {y+2*s} {x} {y+14*s} Q{x-2*s} {y+2*s} {x-14*s} {y} Q{x-2*s} {y-2*s} {x} {y-14*s}z" fill="{c}"/>'
def check(cx,cy,r):
    return (f'<circle cx="{cx}" cy="{cy+4}" r="{r}" fill="#0b6a37"/><circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#rGreen)" filter="url(#shs)"/>'
            f'<path d="M{cx-r*.45} {cy} l{r*.3} {r*.32} l{r*.6} -{r*.62}" stroke="#fff" stroke-width="{r*.22}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
def cross(cx,cy,r):
    return (f'<circle cx="{cx}" cy="{cy+4}" r="{r}" fill="#a3242c"/><circle cx="{cx}" cy="{cy}" r="{r}" fill="#e0525b" filter="url(#shs)"/>'
            f'<path d="M{cx-r*.35} {cy-r*.35} l{r*.7} {r*.7} M{cx+r*.35} {cy-r*.35} l-{r*.7} {r*.7}" stroke="#fff" stroke-width="{r*.2}" stroke-linecap="round"/>')
def person(cx,cy,r,fill='url(#rGreen)'):
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" filter="url(#shs)"/>'
            f'<circle cx="{cx}" cy="{cy-r*.22}" r="{r*.26}" fill="#eafff2"/>'
            f'<path d="M{cx-r*.48} {cy+r*.55} q {r*.48} -{r*.62} {r*.96} 0" fill="#eafff2"/>')
def gear(cx,cy,r,fill='url(#gGreen)',hole='url(#gWhite)',teeth=8):
    pts=[]
    for i in range(teeth*2):
        a=i*math.pi/teeth
        rr=r if i%2==0 else r*.78
        for d in (-.22,.22):
            pts.append((cx+rr*math.cos(a+d*math.pi/teeth*1.6), cy+rr*math.sin(a+d*math.pi/teeth*1.6)))
    path='M'+' L'.join(f'{x:.1f} {y:.1f}' for x,y in pts)+'Z'
    return (f'<g filter="url(#sh)"><path d="{path}" fill="{fill}"/><circle cx="{cx}" cy="{cy}" r="{r*.38}" fill="{hole}"/>'
            f'<ellipse cx="{cx-r*.35}" cy="{cy-r*.45}" rx="{r*.3}" ry="{r*.14}" fill="#fff" opacity=".35"/></g>')
def card(x,y,w,h,rx=18,fill='url(#gWhite)'):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" filter="url(#sh)"/>'
def lines(x,y,w,n,gap=26,first='#1fa35a'):
    s=''
    for i in range(n):
        s+=f'<rect x="{x}" y="{y+i*gap}" width="{w*(1 if i%3==0 else .72 if i%3==1 else .85)}" height="11" rx="5.5" fill="{first if i==0 else "#c9d8cf"}"/>'
    return s
def ticks(x,y,n,gap=34,w=120):
    s=''
    for i in range(n):
        s+=(f'<rect x="{x}" y="{y+i*gap}" width="24" height="24" rx="7" fill="url(#gGreen)"/>'
            f'<path d="M{x+6} {y+i*gap+12} l5 6 l9 -11" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<rect x="{x+34}" y="{y+i*gap+6}" width="{w*(1 if i%2==0 else .7)}" height="11" rx="5.5" fill="#c9d8cf"/>')
    return s
def clipboard(x,y,w,h,inner):
    return (f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="url(#gGreen)"/>'
            f'<rect x="{x+12}" y="{y+22}" width="{w-24}" height="{h-34}" rx="10" fill="url(#gWhite)"/>'
            f'<rect x="{x+w/2-30}" y="{y-12}" width="60" height="28" rx="9" fill="url(#gGrey)"/></g>'+inner)
def laptop(x,y,w,screen):
    h=w*.62
    return (f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="url(#gGreen)"/>'
            f'<rect x="{x+12}" y="{y+12}" width="{w-24}" height="{h-24}" rx="9" fill="url(#gWhite)"/>'
            f'<path d="M{x-30} {y+h+4} h{w+60} l-14 22 h-{w+32} z" fill="url(#gGreenSide)"/>'
            f'<rect x="{x-30}" y="{y+h}" width="{w+60}" height="10" rx="5" fill="url(#gGreen)"/></g>'+screen)
def phone(x,y,w,h,screen):
    return (f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="26" fill="url(#gGreenSide)"/>'
            f'<rect x="{x+9}" y="{y+9}" width="{w-18}" height="{h-18}" rx="19" fill="url(#gWhite)"/>'
            f'<rect x="{x+w/2-18}" y="{y+16}" width="36" height="7" rx="3.5" fill="#2b3531"/></g>'+screen)
def coin(cx,cy,r=28):
    return (f'<ellipse cx="{cx}" cy="{cy+7}" rx="{r}" ry="{r*.4}" fill="#b07a10"/><ellipse cx="{cx}" cy="{cy}" rx="{r}" ry="{r*.4}" fill="url(#gGold)"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{r*.68}" ry="{r*.26}" fill="none" stroke="#fff3c4" stroke-width="2" opacity=".8"/>')
def coins(cx,cy,n,r=30):
    return ''.join(coin(cx,cy-i*11,r) for i in range(n))
def shield(cx,cy,s):
    return (f'<g filter="url(#sh)"><path d="M{cx} {cy-60*s} L{cx+52*s} {cy-40*s} V{cy+4*s} Q{cx+50*s} {cy+52*s} {cx} {cy+70*s} Q{cx-50*s} {cy+52*s} {cx-52*s} {cy+4*s} V{cy-40*s}Z" fill="url(#gGreen)"/>'
            f'<path d="M{cx} {cy-44*s} L{cx+38*s} {cy-29*s} V{cy+4*s} Q{cx+36*s} {cy+40*s} {cx} {cy+54*s}Z" fill="#fff" opacity=".18"/>'
            f'<path d="M{cx-20*s} {cy+4*s} l14 {15*s} l28 {-30*s}" stroke="#fff" stroke-width="{9*s}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>')
def clock(cx,cy,r):
    return (f'<g filter="url(#sh)"><circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#gGreen)"/><circle cx="{cx}" cy="{cy}" r="{r*.8}" fill="url(#gWhite)"/>'
       + ''.join(f'<circle cx="{cx+r*.66*math.cos(a*math.pi/6)}" cy="{cy+r*.66*math.sin(a*math.pi/6)}" r="{r*.05}" fill="#1a8f4d"/>' for a in range(12))
       + f'<path d="M{cx} {cy} L{cx} {cy-r*.52}" stroke="#0e5c33" stroke-width="{r*.1}" stroke-linecap="round"/><path d="M{cx} {cy} L{cx+r*.38} {cy+r*.22}" stroke="#1fa35a" stroke-width="{r*.08}" stroke-linecap="round"/>'
       f'<circle cx="{cx}" cy="{cy}" r="{r*.1}" fill="url(#rGold)"/></g>')
def calendar(x,y,w,h,hl=(3,2)):
    s=card(x,y,w,h)
    s+=f'<path d="M{x} {y+18} a18 18 0 0 1 18 -18 h{w-36} a18 18 0 0 1 18 18 v{h*.2-18} h-{w} z" fill="url(#gGreen)"/>'
    for i in range(2):
        rx=x+w*(.3+.4*i); s+=f'<rect x="{rx-5}" y="{y-12}" width="10" height="26" rx="5" fill="url(#gGrey)"/>'
    cw=(w-36)/5; ch=(h*.8-30)/4
    for r in range(4):
        for c in range(5):
            cx=x+18+c*cw; cy=y+h*.2+12+r*ch
            s+=f'<rect x="{cx+3}" y="{cy+3}" width="{cw-6}" height="{ch-6}" rx="6" fill="{"url(#gGreen)" if (c,r)==hl else "#dcebe2"}"/>'
    return s
def photo(x,y,w,h,rot=0):
    return (f'<g transform="rotate({rot} {x+w/2} {y+h/2})" filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="url(#gWhite)"/>'
            f'<rect x="{x+10}" y="{y+10}" width="{w-20}" height="{h-20}" rx="9" fill="#d5efdf"/>'
            f'<path d="M{x+10} {y+h-10} L{x+w*.38} {y+h*.45} L{x+w*.58} {y+h*.68} L{x+w*.72} {y+h*.55} L{x+w-10} {y+h-10}Z" fill="url(#gGreen)"/>'
            f'<circle cx="{x+w*.72}" cy="{y+h*.3}" r="{w*.08}" fill="url(#rGold)"/></g>')
def toggle(x,y,on=True):
    return (f'<rect x="{x}" y="{y}" width="58" height="30" rx="15" fill="{"url(#gGreen)" if on else "#c9d8cf"}"/>'
            f'<circle cx="{x+(43 if on else 15)}" cy="{y+15}" r="11" fill="#fff"/>')
def bolt(x,y,s=1):
    return f'<path filter="url(#shs)" d="M{x+18*s} {y} L{x} {y+46*s} H{x+20*s} L{x+10*s} {y+84*s} L{x+44*s} {y+30*s} H{x+24*s} L{x+34*s} {y}Z" fill="url(#gGold)"/>'
def arrow(x1,y1,x2,y2):
    return (f'<path d="M{x1} {y1} C{(x1+x2)/2} {y1} {(x1+x2)/2} {y2} {x2-10} {y2}" stroke="#1a8f4d" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="2 12"/>'
            f'<path d="M{x2-16} {y2-10} L{x2} {y2} L{x2-16} {y2+10}Z" fill="#1a8f4d"/>')
def node(x,y,w,h,label_w=.6,fill='url(#gWhite)',icon=''):
    return card(x,y,w,h,16,fill)+f'<rect x="{x+16}" y="{y+h/2-6}" width="{w*label_w}" height="12" rx="6" fill="#c9d8cf"/>'+icon

out={}
# 1 Alur kerja: tiga simpul terhubung + roda gigi
out['alur']=(platform()+bush(85,352)+
    node(70,90,170,64)+check(222,92,22)+arrow(245,122,330,200)+
    node(330,170,170,64)+arrow(330,236,250,290)+
    node(110,262,170,64)+check(262,264,22)+gear(520,110,58)+spark(590,215,.9)+spark(60,210,.7,'#6fd39b'))
# 2 Integrasi: dua jendela aplikasi + steker
plug=('<g filter="url(#sh)"><rect x="268" y="196" width="56" height="62" rx="14" fill="url(#gGold)"/>'
      '<rect x="281" y="176" width="9" height="24" rx="4" fill="url(#gGrey)"/><rect x="302" y="176" width="9" height="24" rx="4" fill="url(#gGrey)"/>'
      '<rect x="330" y="196" width="56" height="62" rx="14" fill="url(#gGreen)"/><rect x="342" y="214" width="32" height="26" rx="6" fill="#0b5c31"/></g>')
win=lambda x,y,f: (card(x,y,180,150,16)+f'<path d="M{x} {y+16} a16 16 0 0 1 16 -16 h148 a16 16 0 0 1 16 16 v14 h-180z" fill="{f}"/>'
      +''.join(f'<circle cx="{x+18+i*14}" cy="{y+15}" r="4.5" fill="#fff" opacity=".8"/>' for i in range(3))+lines(x+20,y+50,120,3,24))
out['integrasi']=(platform()+win(52,120,'url(#gGreen)')+win(410,90,'url(#gGreenSide)')+
    '<path d="M232 228 C250 228 250 228 268 228" stroke="#1a8f4d" stroke-width="10" stroke-linecap="round"/>'
    '<path d="M386 228 C400 228 400 180 410 180" stroke="#1a8f4d" stroke-width="10" stroke-linecap="round" fill="none"/>'
    +plug+check(500,300,30)+spark(320,120,1.1)+bush(110,352,.9))
# 3 Pengaturan: roda gigi besar + panel penggeser
sl=card(330,110,230,200)+''.join(
    f'<rect x="352" y="{150+i*50}" width="186" height="10" rx="5" fill="#dcebe2"/><rect x="352" y="{150+i*50}" width="{[120,70,150][i]}" height="10" rx="5" fill="url(#gGreen)"/>'
    f'<circle cx="{352+[120,70,150][i]}" cy="{155+i*50}" r="14" fill="url(#rWhite)" filter="url(#shs)"/>' for i in range(3))
out['pengaturan']=(platform()+gear(200,200,96)+gear(300,300,46,'url(#gGold)')+sl+spark(560,80,1)+bush(560,352,.9))
# 4 Konfigurasi: blok modul (puzzle/kotak) + saklar
blocks=''
for i,(bx,by,f) in enumerate([(110,170,'url(#gGreen)'),(210,170,'url(#gWhite)'),(110,270,'url(#gWhite)'),(210,270,'url(#gGold)'),(160,80,'url(#gGreenSide)')]):
    blocks+=card(bx,by,88,88,18,f)+f'<rect x="{bx+28}" y="{by+28}" width="32" height="32" rx="9" fill="#fff" opacity=".55"/>'
sw=card(360,120,210,190)+toggle(380,150,True)+toggle(380,200,False)+toggle(380,250,True)+lines(452,159,90,1)+f'<rect x="452" y="209" width="80" height="11" rx="5.5" fill="#c9d8cf"/><rect x="452" y="259" width="96" height="11" rx="5.5" fill="#c9d8cf"/>'
out['konfigurasi']=(platform()+blocks+sw+spark(580,90,.9)+bush(590,352,.8))
# 5 Karyawan: tiga orang + kartu ID
idc=('<g transform="translate(390 120) rotate(6)" filter="url(#sh)"><rect x="0" y="0" width="170" height="210" rx="20" fill="url(#gGreen)"/>'
     '<rect x="14" y="40" width="142" height="156" rx="12" fill="url(#gWhite)"/><rect x="62" y="12" width="46" height="16" rx="8" fill="#0b5c31"/>'
     '<circle cx="85" cy="92" r="30" fill="url(#rGreen)"/><circle cx="85" cy="85" r="11" fill="#eafff2"/><path d="M68 108 q17 -20 34 0" fill="#eafff2"/>'
     '<rect x="38" y="138" width="94" height="11" rx="5.5" fill="#1fa35a"/><rect x="50" y="160" width="70" height="9" rx="4.5" fill="#c9d8cf"/></g>')
out['karyawan']=(platform()+person(170,250,62)+person(270,262,52,'url(#rGold)')+person(90,282,44)+idc+spark(330,120,.9)+bush(590,352,.8))
# 6 SDM & gaji: jam + amplop gaji + koin + kalender
env=('<g filter="url(#sh)"><rect x="330" y="170" width="200" height="130" rx="16" fill="url(#gWhite)"/>'
     '<path d="M330 186 L430 250 L530 186" stroke="#bcd3c6" stroke-width="4" fill="none"/>'
     '<rect x="360" y="140" width="140" height="60" rx="10" fill="url(#gGreen)"/><text x="430" y="181" text-anchor="middle" font-family="Inter,Arial" font-weight="800" font-size="30" fill="#fff">Rp</text></g>')
out['sdm']=(platform()+calendar(80,110,200,180,(2,1))+clock(250,250,72)+env+coins(560,320,4,30)+spark(560,110,.9))
# 7 Langganan: kartu paket + lencana bintang + kalender kecil
star=lambda cx,cy,r: f'<path d="M{cx} {cy-r} L{cx+r*.29} {cy-r*.4} L{cx+r*.95} {cy-r*.31} L{cx+r*.47} {cy+r*.15} L{cx+r*.59} {cy+r*.81} L{cx} {cy+r*.5} L{cx-r*.59} {cy+r*.81} L{cx-r*.47} {cy+r*.15} L{cx-r*.95} {cy-r*.31} L{cx-r*.29} {cy-r*.4}Z" fill="url(#gGold)" filter="url(#shs)"/>'
pc=('<g transform="translate(120 90) rotate(-6)">'+card(0,0,250,230,22)+'<path d="M0 22 a22 22 0 0 1 22 -22 h206 a22 22 0 0 1 22 22 v48 h-250z" fill="url(#gGreen)"/>'
    '<rect x="26" y="26" width="110" height="16" rx="8" fill="#fff" opacity=".85"/>'+ticks(26,96,3,38,150)+'</g>')
out['langganan']=(platform()+pc+'<circle cx="470" cy="170" r="80" fill="url(#rGreen)" filter="url(#sh)"/><circle cx="470" cy="170" r="60" fill="#0b6a37" opacity=".35"/>'+star(470,170,46)
    +'<path d="M430 236 l-20 80 30 -16 18 28 14 -82z M510 236 l20 80 -30 -16 -18 28 -14 -82z" fill="url(#gGreenSide)"/>'+check(560,300,30)+spark(90,90,.9))
# 8 Persetujuan: clipboard + centang besar + tanda silang kecil + perisai
cb=clipboard(150,90,220,250,ticks(184,150,4,40,130))
out['persetujuan']=(platform()+cb+check(390,300,46)+cross(420,170,26)+shield(510,210,1)+spark(110,110,.8))
# 9 Riwayat aktivitas: daftar garis waktu + kaca pembesar + jam
tl=card(120,80,260,260)
for i in range(4):
    y=120+i*55
    tl+=f'<circle cx="152" cy="{y+6}" r="11" fill="{["url(#rGreen)","url(#rGold)","url(#rGreen)","url(#rWhite)"][i]}"/>'
    tl+=f'<rect x="176" y="{y-2}" width="{[160,120,150,100][i]}" height="11" rx="5.5" fill="{"#1fa35a" if i==0 else "#c9d8cf"}"/><rect x="176" y="{y+16}" width="90" height="8" rx="4" fill="#dcebe2"/>'
tl+='<rect x="150" y="128" width="4" height="170" fill="#dcebe2"/>'
mag=('<g filter="url(#sh)"><circle cx="440" cy="210" r="64" fill="url(#gGreen)"/><circle cx="440" cy="210" r="48" fill="#e6f6ec"/>'
     '<ellipse cx="420" cy="190" rx="20" ry="10" fill="#fff" opacity=".7"/><rect x="480" y="258" width="28" height="80" rx="14" fill="url(#gGreenSide)" transform="rotate(-40 494 298)"/></g>')
out['aktivitas']=(platform()+tl+mag+clock(560,120,44)+bush(90,352,.9))
# 10 Otomatisasi: dua roda gigi + petir + jam
out['otomatisasi']=(platform()+gear(230,210,92)+gear(370,280,56,'url(#gGold)')+bolt(420,80,1.4)+clock(530,230,58)+spark(110,100,.9)+bush(100,352,.8))
# 11 Halaman bisnis: HP berisi halaman toko + QR + bola dunia
scr=('<rect x="250" y="80" width="140" height="56" rx="10" fill="url(#gGreen)"/>'
     '<rect x="250" y="148" width="64" height="64" rx="10" fill="#d5efdf"/><rect x="326" y="148" width="64" height="64" rx="10" fill="#d5efdf"/>'
     '<rect x="250" y="224" width="140" height="11" rx="5.5" fill="#c9d8cf"/><rect x="250" y="244" width="100" height="11" rx="5.5" fill="#c9d8cf"/>'
     '<rect x="250" y="276" width="140" height="30" rx="15" fill="url(#gGreen)"/>')
qr=card(430,150,130,130,16)+''.join(f'<rect x="{446+c*16}" y="{166+r*16}" width="13" height="13" rx="2" fill="#14251f"/>' for r in range(6) for c in range(6) if (r*7+c*3+r*c)%3!=1)
glb=('<g filter="url(#sh)"><circle cx="140" cy="190" r="70" fill="url(#rGreen)"/>'
     '<ellipse cx="140" cy="190" rx="30" ry="70" fill="none" stroke="#eafff2" stroke-width="4"/><path d="M70 190 h140 M84 150 h112 M84 230 h112" stroke="#eafff2" stroke-width="4"/></g>')
out['halaman']=(platform()+glb+phone(230,50,180,300,scr)+qr+spark(590,110,.9))
# 12 Foto & media: tumpukan foto + kamera
cam=('<g filter="url(#sh)"><rect x="380" y="190" width="190" height="130" rx="22" fill="url(#gGreenSide)"/><rect x="410" y="170" width="60" height="30" rx="10" fill="url(#gGreen)"/>'
     '<circle cx="475" cy="255" r="46" fill="url(#gWhite)"/><circle cx="475" cy="255" r="32" fill="#1f3a2d"/><circle cx="475" cy="255" r="18" fill="url(#rGreen)"/>'
     '<circle cx="466" cy="246" r="6" fill="#fff" opacity=".8"/><circle cx="545" cy="212" r="8" fill="url(#rGold)"/></g>')
out['media']=(platform()+photo(90,120,200,160,-10)+photo(170,90,210,170,6)+cam+spark(120,90,.9)+check(150,320,26))
dst=os.path.join(HERE,'out'); os.makedirs(dst,exist_ok=True)
for k,v in out.items(): open(os.path.join(dst,k+'.svg'),'w').write(svg(v))
print(' '.join(out))
