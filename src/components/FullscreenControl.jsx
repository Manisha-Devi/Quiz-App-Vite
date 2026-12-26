import React,{useCallback,useEffect,useState} from "react";
import {useLocation} from "react-router-dom";

const fullscreenElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;

export default function FullscreenControl(){
 const {pathname,search}=useLocation();
 const [active,setActive]=useState(()=>!!fullscreenElement());
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const toggle=useCallback(async()=>{
  if(busy)return;
  setError("");setBusy(true);
  try{
   if(fullscreenElement()){
    const exit=document.exitFullscreen||document.webkitExitFullscreen;
    if(!exit)throw new Error("Fullscreen exit is unavailable in this browser.");
    await exit.call(document);
   }else{
    const root=document.documentElement;
    const enter=root.requestFullscreen||root.webkitRequestFullscreen;
    if(!enter)throw new Error("Fullscreen is not supported by this browser.");
    await enter.call(root);
   }
  }catch(e){setError(e?.message==="Fullscreen is not supported by this browser."?e.message:"Could not change fullscreen. Your browser may restrict this feature.");}
  finally{setActive(!!fullscreenElement());setBusy(false);}
 },[busy]);
 useEffect(()=>{
  const sync=()=>setActive(!!fullscreenElement());
  document.addEventListener("fullscreenchange",sync);
  document.addEventListener("webkitfullscreenchange",sync);
  sync();
  return()=>{document.removeEventListener("fullscreenchange",sync);document.removeEventListener("webkitfullscreenchange",sync);};
 },[]);
 useEffect(()=>{setError("");},[pathname,search]);
 useEffect(()=>{
  const key=e=>{
   if(e.defaultPrevented||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.isComposing||e.target?.closest?.("input,textarea,select,[contenteditable]:not([contenteditable='false'])"))return;
   if(e.key.toLowerCase()==="f"||(pathname==="/extract"&&e.key==="F11")){
    e.preventDefault();toggle();
   }
  };
  window.addEventListener("keydown",key);
  return()=>window.removeEventListener("keydown",key);
 },[toggle,pathname]);
 return <div className="vn-fullscreen-control">
  <button type="button" className="vn-fullscreen-button" disabled={busy} onClick={toggle} aria-pressed={active} aria-label={active?"Exit fullscreen":"Enter fullscreen"} title={active?"Exit fullscreen (F)":"Enter fullscreen (F)"}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={active?"M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6":"M9 3H3v6m12-6h6v6M9 21H3v-6m12 6h6v-6"}/></svg>
  </button>
  {error&&<span className="vn-fullscreen-message" role="status" onClick={()=>setError("")}>{error}</span>}
 </div>;
}
