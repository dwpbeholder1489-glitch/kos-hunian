// Deterministic timeline and procedural two-link leg IK. Units: seconds, radians, scene units.
const ACTIONS=["idle","walk","run","wave","point","carry","reach","nod","sit","draw","lookUp","explain"];
function clamp(v,a=0,b=1){return Math.min(b,Math.max(a,v))}

function smooth(v){v=clamp(v);return v*v*(3-2*v)}

function ease(v,kind){v=clamp(v);return kind==='linear'?v:kind==='easeIn'?v*v:kind==='easeOut'?1-(1-v)**2:smooth(v)}

function mix(a,b,t){return Array.isArray(a)?a.map((v,i)=>mix(v,b[i],t)):a+(b-a)*t}

function validVec(v){return Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1000)}

function validateMotion(o,duration,kind='object'){
 const frames=o.keyframes;if(frames!==undefined){
  if(!Array.isArray(frames)||frames.length>120)throw Error('Keyframe: maksimal 120 per track.');
  let prev=-1;
  for(const k of frames){
   if(!k||typeof k.time!=='number'||!Number.isFinite(k.time)||k.time<0||k.time>duration||k.time<=prev)throw Error('Waktu keyframe harus unik, urut, dan di dalam scene.');
   prev=k.time;
   if(k.easing!==undefined&&!['linear','easeIn','easeOut','easeInOut'].includes(k.easing))throw Error('Easing keyframe tidak valid.');
   const fields=kind==='camera'?['position','target']:['position','rotation','scale'];
   if(!fields.some(f=>k[f]!==undefined)&&!(kind==='camera'&&k.fov!==undefined))throw Error('Keyframe tanpa properti.');
   for(const f of fields)if(k[f]!==undefined&&(!validVec(k[f])||(f==='scale'&&k[f].some(x=>x<.01||x>100))))throw Error('Vektor keyframe tidak valid: '+f);
   if(kind==='camera'&&k.fov!==undefined&&(!Number.isFinite(k.fov)||k.fov<20||k.fov>85))throw Error('FOV 20–85.');
  }
 }
 if(o.motionTrack!==undefined){
  if(kind!=='object'||o.type!=='character'||!Array.isArray(o.motionTrack)||o.motionTrack.length>60)throw Error('Motion track khusus karakter, maksimal 60 cue.');
  let prev=-1;
  for(const k of o.motionTrack){
   if(!k||!Number.isFinite(k.time)||k.time<0||k.time>=duration||k.time<=prev||!ACTIONS.includes(k.action)||(k.blend!==undefined&&(!Number.isFinite(k.blend)||k.blend<0||k.blend>3)))throw Error('Cue gerak harus urut, action valid, blend 0–3 detik.');
   prev=k.time;
  }
 }
}

function keyValue(frames,key,time,base){
 const track=(frames||[]).filter(k=>k[key]!==undefined);
 if(!track.length)return base;
 let prior={time:0,[key]:base};
 for(const k of track){if(time<k.time){return mix(prior[key],k[key],ease((time-prior.time)/Math.max(.000001,k.time-prior.time),k.easing));}prior=k;}
 return prior[key];
}

function traveled(frames,time,origin,destination,duration){
 const track=(frames||[]).filter(k=>k.position!==undefined);
 if(!track.length)return Math.hypot(destination[0]-origin[0],destination[2]-origin[2])*smooth(time/duration);
 let prev={time:0,position:origin},total=0;
 for(const k of track){
  const d=Math.hypot(k.position[0]-prev.position[0],k.position[2]-prev.position[2]);
  if(time<k.time)return total+d*ease((time-prev.time)/Math.max(.000001,k.time-prev.time),k.easing);
  if(k.time>0)total+=d;prev=k;
 }return total;
}

function solveLeg(z,y,upper=.29,lower=.28){
 const d=Math.hypot(z,y),reach=clamp(d,Math.abs(upper-lower)+.00001,upper+lower-.00001);
 const knee=Math.acos(clamp((reach*reach-upper*upper-lower*lower)/(2*upper*lower),-1,1));
 const hip=Math.atan2(-z,-y)-Math.atan2(lower*Math.sin(knee),upper+lower*Math.cos(knee));
 return [hip,knee,-hip-knee];
}

function footPath(distance,cycle,phaseOffset,run){
 const p=((distance/cycle+phaseOffset)%1+1)%1,stance=run?.48:.62;
 const reach=cycle*stance/2;
 if(p<stance)return [reach-cycle*p,0];
 const t=(p-stance)/(1-stance);
 return [-reach+2*reach*smooth(t),(run?.16:.105)*Math.sin(Math.PI*t)];
}

function pose(action,t,distance,speed=1,amplitude=1){
 const gait=action==='walk'||action==='run',run=action==='run',cycle=run?.62:.48;
 const phase=t*speed*Math.PI*2;
 const d=distance===null?t*speed*cycle:distance;
 const swing=Math.sin(d/cycle*Math.PI*2);
 let body=gait?.015*Math.cos(d/cycle*Math.PI*4)*amplitude:.008*Math.sin(phase*.5);
 const sway=gait?.045*swing*amplitude:.015*Math.sin(phase*.5);
 const arms=[0,1].map(i=>[gait?(i?1:-1)*swing*(run?.72:.45)*amplitude:.045*Math.sin(phase*.5+i*Math.PI),0,(i?1:-1)*.09]);
 const elbows=[-.12,-.12];
 let head=[0,0,-sway*.6];
 if(action==='wave'){arms[1]=[-.35,0,1.22];elbows[1]=-.8+.32*Math.sin(phase*1.2);}
 if(action==='point'){arms[1]=[-1.42,-.12,.17];elbows[1]=-.14;head=[0,.12,0];}
 if(action==='carry'){arms[0]=[-.75,0,-.18];arms[1]=[-.75,0,.18];elbows[0]=elbows[1]=-1.2;}
 if(action==='reach'){arms[1]=[-1.15-.12*Math.sin(phase),0,.12];elbows[1]=-.52;head=[.10,0,0];}
 if(action==='nod')head=[.17*Math.sin(phase),0,0];
 if(action==='lookUp')head=[-.35,0,0];
 if(action==='draw'){arms[1]=[-.65-.08*Math.sin(phase*1.6),0,.12];elbows[1]=-.95+.11*Math.sin(phase*1.6);head=[.25,0,0];}
 if(action==='explain'){arms[0]=[-.55,0,-.35];arms[1]=[-.65+.16*Math.sin(phase),0,.35];elbows[0]=-.6;elbows[1]=-.55;}
 if(action==='sit'){body=-.28;arms[0]=[-.7,0,-.09];arms[1]=[-.7,0,.09];elbows[0]=elbows[1]=-.35;}
 let legs=[0,.5].map(offset=>{const [z,lift]=gait?footPath(d,cycle,offset,run):[0,0];return solveLeg(z*amplitude,.09+lift*amplitude-(.60+body));});
 if(action==='sit')legs=[[-Math.PI/2,Math.PI/2,0],[-Math.PI/2,Math.PI/2,0]];
 const blinkCycle=(t+.8)%4.1,blink=blinkCycle<.13?1-.9*Math.sin(Math.PI*blinkCycle/.13):1;
 return {body,torso:[gait?-.04*amplitude:0,0,sway],head,arms,elbows,legs,blink};
}

function actionPose(o,t,distance,amplitude=1){
 const speed=clamp(typeof o.speed==='number'&&Number.isFinite(o.speed)?o.speed:1,.1,4);
 const track=o.motionTrack||[];let action=ACTIONS.includes(o.motion)?o.motion:'idle',prior=action,last=null;
 for(const cue of track){if(cue.time>t)break;prior=action;action=cue.action;last=cue;}
 const b=pose(action,t,distance,speed,amplitude);
 if(!last||last.blend===0)return b;
 const w=smooth((t-last.time)/(last.blend??.25));
 if(w>=1||prior===action)return b;
 const a=pose(prior,t,distance,speed,amplitude);
 return Object.fromEntries(Object.keys(b).map(k=>[k,mix(a[k],b[k],w)]));
}
export {validateMotion,keyValue,traveled,solveLeg,footPath,actionPose};
