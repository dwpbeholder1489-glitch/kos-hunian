import {assessVideo} from './render-quality.mjs';
export async function probeVideo(blob,expected){
 const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
 const url=URL.createObjectURL(blob);
 let timer;
 try{
  const meta=await new Promise((resolve,reject)=>{
   const finish=()=>resolve({duration:video.duration,width:video.videoWidth,height:video.videoHeight,firstFrame:video.readyState>=2});
   video.addEventListener('loadeddata',finish,{once:true});
   video.addEventListener('error',()=>reject(Error('Browser tidak dapat mendekode hasil video.')),{once:true});
   timer=setTimeout(()=>resolve({duration:video.duration,width:video.videoWidth,height:video.videoHeight,firstFrame:video.readyState>=2}),8000);
   video.src=url;
  });
  return {...assessVideo(meta,expected),meta};
 }catch(e){return {ok:false,issues:[e.message]};}
 finally{clearTimeout(timer);video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}
export function deviceCapabilities(){
 return {secure:window.isSecureContext===true,webcodecs:typeof VideoEncoder!=='undefined'&&typeof VideoFrame!=='undefined',audioEncoder:typeof AudioEncoder!=='undefined',mediaRecorder:typeof MediaRecorder!=='undefined',offlineAudio:!!(window.OfflineAudioContext||window.webkitOfflineAudioContext),indexedDB:typeof indexedDB!=='undefined'};
}
