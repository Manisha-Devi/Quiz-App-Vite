import React,{useEffect,useState} from "react";
import {useLocation} from "react-router-dom";
import {openDb} from "../utils/indexedDB";
import {studentToken,sessionFingerprint,retryPracticeSubmission} from "../services/studentStudyApi";
let running=false;
export default function SubmissionRecovery(){
 const {pathname}=useLocation();
 const [message,setMessage]=useState("");
 useEffect(()=>{
  let active=true;
  const recover=async()=>{
   const owner=studentToken();
   if(!owner||!navigator.onLine||running||pathname==="/exam")return;
   running=true;
   try{
    const prefix="studentSubmission:"+await sessionFingerprint(owner)+":";
    const db=await openDb();
    const keys=await new Promise((resolve,reject)=>{
     const request=db.transaction("examData","readonly").objectStore("examData").getAllKeys(IDBKeyRange.bound(prefix,prefix+"\uffff"));
     request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    let failed=0,done=0;
    for(const key of keys){
     if(!active||studentToken()!==owner)break;
     try{await retryPracticeSubmission(String(key).slice(prefix.length));done++;}catch{failed++;}
    }
    if(active)setMessage(failed?failed+" submission(s) pending — local data retained.":done?"Pending quiz history synchronized.":"");
   }catch{if(active)setMessage("Pending submission recovery unavailable.");}
   finally{running=false;}
  };
  recover();
  window.addEventListener("online",recover);
  const timer=setInterval(recover,30000);
  return()=>{active=false;clearInterval(timer);window.removeEventListener("online",recover);};
 },[pathname]);
 return message&&studentToken()?<div role="status" style={{padding:8,textAlign:"center",fontSize:13}}>{message}</div>:null;
}
