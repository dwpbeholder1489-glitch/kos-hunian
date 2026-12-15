// Original miniature example inspired by educational visual storytelling, not a copy of a reference video.
const colors=['#ed483d','#ff9c37','#f3db4d','#70d46a','#5cb9ff','#a487ec'];
export const educationSample={version:1,title:'Eksperimen cahaya — demo visual edukasi',width:720,height:1280,fps:30,scenes:[
 {title:'Halaman rumah',duration:5,background:'#83bde1',lighting:{preset:'natural',rimIntensity:.35},effects:{vignette:.1},fog:{near:15,far:45},camera:{from:[5,3.1,9],to:[3.6,2.6,7],target:[0,1.2,0]},subtitles:[{start:0,end:2.5,text:'Kenapa langit terlihat biru?'},{start:2.5,end:5,text:'Mari kita lihat bagaimana cahaya bergerak.'}],objects:[
 {type:'box',position:[0,-.15,0],size:[16,.3,14],color:'#beab80',texture:'paper'},
 {type:'house',position:[0,0,-3.5],scale:[1.1,1.1,1.1]},
 {type:'fence',position:[-3.8,0,0],rotation:[0,90,0]},
 {type:'tree',position:[-3.5,0,-2]},{type:'tree',position:[3.8,0,-3],seed:91},
 {type:'table',position:[1.9,0,1.3]},{type:'character',position:[-1.5,0,1.2],to:[0,0,1.2],facePath:true,color:'#86b6d3',prop:'paper',motion:'walk',motionTrack:[{time:3.1,action:'explain',blend:.4}]}
 ]},
 {title:'Prisma dan spektrum',duration:5,background:'#273642',lighting:{preset:'studio',keyIntensity:1.8},effects:{bloom:.2,vignette:.2},camera:{from:[4,2.5,6],to:[3,2,4.8],target:[0,1.2,0]},subtitles:[{start:0,end:2.4,text:'Cahaya putih terdiri dari berbagai warna.'},{start:2.4,end:5,text:'Prisma dapat memisahkan spektrumnya.'}],objects:[
 {type:'table',position:[0,0,0],scale:[2,1,1.6]},
 {type:'prism',position:[0,1.35,0]},
 {type:'lightBeam',position:[-2,1.35,0],end:[2,0,0],color:'#ffffff'},
 ...colors.map((color,i)=>({type:'lightBeam',position:[.1,1.35,0],end:[2.4,(i-2.5)*.12,.25],color,radius:.025}))
 ]},
 {title:'Ilustrasi gelombang',duration:5,background:'#234b79',lighting:{preset:'studio'},camera:{from:[0,.3,6.5],to:[0,.1,5.7],target:[0,0,0]},subtitles:[{start:0,end:2.5,text:'Setiap warna memiliki panjang gelombang berbeda.'},{start:2.5,end:5,text:'Ilustrasi ini tidak menggunakan skala fisik sebenarnya.'}],objects:[
 {type:'moleculeBubble',position:[0,0,0],count:18},
 ...colors.map((color,i)=>({type:'wave',position:[0,1.03-i*.39,.45],length:2.5,amplitude:.09,wavelength:.95-i*.115,frequency:.65,color}))
 ]},
 {title:'Atmosfer planet',duration:5,background:'#050a14',lighting:{preset:'night',keyIntensity:4,ambient:.3},effects:{bloom:.12,vignette:.2},camera:{from:[4,2,7],to:[2,1,5.8],target:[0,0,0]},subtitles:[{start:0,end:2.5,text:'Atmosfer memengaruhi bagaimana cahaya tersebar.'},{start:2.5,end:5,text:'Model planet ini hanya ilustrasi.'}],objects:[
 {type:'starfield',seed:3},{type:'planet',frequency:.12,seed:14},
 {type:'solarPanel',position:[2.8,-1,0],rotation:[20,0,65],scale:[.7,.7,.7]}
 ]}
]};
