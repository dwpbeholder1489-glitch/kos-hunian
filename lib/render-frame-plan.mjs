// Frame clock independent of wall clock. Resume here means pause/resume in this session.
export function framePlan(total,fps){
 if(!Number.isFinite(total)||total<=0||total>180||![24,30,60].includes(fps))throw Error('Durasi 0–180 detik dan FPS 24/30/60.');
 const count=Math.ceil(total*fps-1e-8);
 return {count,at(i){if(!Number.isInteger(i)||i<0||i>=count)throw Error('Frame di luar timeline.');return {time:i/fps,duration:Math.min(1/fps,total-i/fps)};}};
}
export function outputBudget(total,width,height,fps,quality){
 const pixels=width*height,bitrate=Math.round(Math.max(1000000,Math.min(14000000,pixels*fps*(quality==='high'?.15:quality==='low'?.065:.10))));
 const bytes=Math.ceil(total*(bitrate+160000)/8);
 if(bytes>220*1024*1024)throw Error('Estimasi video terlalu besar untuk buffer lokal. Kurangi resolusi, FPS, durasi atau kualitas.');
 return {bitrate,bytes};
}
export function makeRenderControl(){
 let paused=false,cancelled=false;
 return {pause(){paused=true;},resume(){paused=false;},cancel(){cancelled=true;paused=false;},get paused(){return paused;},get cancelled(){return cancelled;}};
}
