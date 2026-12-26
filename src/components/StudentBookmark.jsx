import React,{useEffect,useState} from "react";
import {studentToken,studyRequest,sessionFingerprint} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
export default function StudentBookmark({questionId}){
 const token=studentToken();
 const [state,setState]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  let active=true;setState(null);setError("");
  if(token&&questionId)(async()=>{
   const meta=await dataManager.getExamData("examMeta");
   if(!meta?.studentAttemptId||meta.studentSession!==await sessionFingerprint(token))return;
   const data=await studyRequest("study",undefined,token);
   if(active)setState({id:questionId,token,saved:data.bookmarks.some(b=>b.questionId===questionId)});
  })().catch(()=>{if(active)setError("Bookmark unavailable");});
  return()=>{active=false;};
 },[token,questionId]);
 if(!state||state.id!==questionId||state.token!==token)return null;
 const toggle=async()=>{
  if(busy)return;setBusy(true);setError("");
  try{await studyRequest("bookmarks",{questionId,saved:!state.saved},token);setState(old=>old?.id===questionId&&old.token===token?{...old,saved:!state.saved}:old);}
  catch{setError("Could not save bookmark. Try again.");}finally{setBusy(false);}
 };
 return <span style={{display:"inline-flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><button type="button" disabled={busy} aria-pressed={state.saved} onClick={toggle} style={{border:"1px solid #8b5cf6",borderRadius:8,padding:"6px 10px",background:state.saved?"#dbeafe":"#ede9fe",color:state.saved?"#1d4ed8":"#5144bb"}}>{state.saved?"★ Saved":"☆ Bookmark"}</button>{error&&<small role="alert">{error}</small>}</span>;
}
