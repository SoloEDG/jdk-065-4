import { useEffect,useState } from 'react';
export function usePlayback(total:number) {
  const [step,setStep]=useState(total),[playing,setPlaying]=useState(false);
  useEffect(()=>{setStep(total);setPlaying(false);},[total]);
  useEffect(()=>{
    if(!playing)return;
    if(step>=total){setPlaying(false);return;}
    const timer=setTimeout(()=>setStep(n=>Math.min(total,n+1)),85);return()=>clearTimeout(timer);
  },[step,total,playing]);
  function toggle(){if(step>=total)setStep(0);setPlaying(v=>!v);}
  return {step,playing,toggle,seek:(n:number)=>{setStep(n);setPlaying(false);}};
}
