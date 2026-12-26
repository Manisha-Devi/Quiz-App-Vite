import dataManager from "../utils/dataManager";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/$/,"");
const key="vidyaneer.student.session";
export function studentToken(){return sessionStorage.getItem(key)||localStorage.getItem(key);}
export async function studyRequest(path,body,expectedToken=studentToken()){
 if(!expectedToken||studentToken()!==expectedToken) throw new Error("Student session changed");
 const response=await fetch(base+"/api/auth/"+path,{method:body===undefined?"GET":"POST",headers:{"Authorization":"Bearer "+expectedToken,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 if(studentToken()!==expectedToken) throw new Error("Student session changed");
 const isJson=response.headers.get("content-type")?.includes("application/json");
 if(!response.ok){const detail=isJson?await response.json().catch(()=>null):null;const error=new Error(detail?.error||"Study sync failed ("+response.status+")");error.status=response.status;throw error;}
 if(response.status===204)return null;
 if(!isJson)throw new Error("Student service returned an invalid response. Check server deployment.");
 return response.json();
}
// Recover completed submissions retained on this device for the current session.
let studyLoad=null;
export function loadStudy(){
 const owner=studentToken();
 if(studyLoad?.owner===owner)return studyLoad.promise;
 const promise=(async()=>{
  let pending=0,recoveryError="";
  if(owner){
   try{
    const fingerprint=await sessionFingerprint(owner);
    const {openDb}=await import("../utils/indexedDB");
    const db=await openDb();
    let keys;
    try{keys=await new Promise((resolve,reject)=>{
     const req=db.transaction("examData","readonly").objectStore("examData").getAllKeys();
     req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });}finally{db.close();}
    const prefix="studentSubmission:"+fingerprint+":";
    for(const key of keys.filter(k=>typeof k==="string"&&k.startsWith(prefix))){
     if(studentToken()!==owner)throw new Error("Student session changed");
     try{await retryPracticeSubmission(key.slice(prefix.length),owner);}
     catch(e){pending++;recoveryError=e.message;}
    }
   }catch(e){recoveryError=e.message;}
  }
  const data=await studyRequest("study",undefined,owner);
  return {...data,pendingSubmissions:pending,submissionRecoveryError:recoveryError};
 })();
 studyLoad={owner,promise};
 promise.finally(()=>{if(studyLoad?.promise===promise)studyLoad=null;}).catch(()=>{});
 return promise;
}
export const saveBookmark=(questionId,saved)=>studyRequest("bookmarks",{questionId,saved});
export const discardPractice=attemptId=>studyRequest("discard-practice",{attemptId});
const snapshotFields=["attemptId","questionIds","answers","optionOrders","currentIndex","reviewFlags","fiftyFiftyFlags","hiddenOptions"];
export function samePracticeSnapshot(remote,local){
 return !!remote&&remote.mode!=="mock"&&snapshotFields.every(k=>JSON.stringify(remote[k]??null)===JSON.stringify(local[k]??null));
}
export function createProgressSync(attemptId,questionIds,initialVersion=0,optionOrders){
 const owner=studentToken();
 let version=initialVersion,queue=Promise.resolve(),conflicted=false;
 return {save(answers,currentIndex,reviewFlags,fiftyFiftyFlags,hiddenOptions){
  const snapshot={attemptId,questionIds:[...questionIds],answers:[...answers],currentIndex,...(reviewFlags?{reviewFlags:[...reviewFlags]}:{}),...(hiddenOptions?{hiddenOptions:hiddenOptions.map(v=>Array.isArray(v)?[...v]:null)}:{}),...(fiftyFiftyFlags?{fiftyFiftyFlags:[...fiftyFiftyFlags]}:{}),...(optionOrders?{optionOrders:optionOrders.map(order=>[...order])}:{})};
  const job=queue.then(async()=>{
   const fingerprint=await sessionFingerprint(owner);
   const pendingKey='studentPending:'+fingerprint+':'+attemptId;
   if(!await dataManager.setExamData(pendingKey,{...snapshot,version,updatedAt:Date.now()}))throw new Error('Could not persist pending progress');
   if(conflicted)throw new Error("Reload saved progress before syncing");
   try{
    const result=await studyRequest("practice-progress",{...snapshot,version},owner);
    version=result.progress.version;await dataManager.deleteExamData(pendingKey);return result.progress;
   }catch(error){
    if(error.status===409){
      // A lost HTTP acknowledgement can leave the server exactly one version ahead.
      // Accept only an exact matching snapshot; never overwrite another device's work.
      const study=await studyRequest("study",undefined,owner);
      const remote=study.activeExams.find(p=>p.attemptId===attemptId);
      if(remote?.version===version+1&&samePracticeSnapshot(remote,snapshot)){
        version=remote.version;await dataManager.deleteExamData(pendingKey);return remote;
      }
      conflicted=true;
    }
    throw error;
   }
  });
  queue=job.catch(()=>{});return job;
 }};
}

export async function sessionFingerprint(value=studentToken()){if(!value)return null;return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");}

export async function readPendingPractice(attemptId){const fingerprint=await sessionFingerprint();if(!fingerprint)return null;return dataManager.getExamData('studentPending:'+fingerprint+':'+attemptId);}

export async function queuePracticeSubmission(attemptId,snapshot,owner=studentToken()){
 const fingerprint=await sessionFingerprint(owner);
 if(!fingerprint||studentToken()!==owner)throw new Error("Student session changed");
 if(!await dataManager.setExamData("studentSubmission:"+fingerprint+":"+attemptId,{...snapshot,attemptId}))throw new Error("Could not persist submission");
}
export async function retryPracticeSubmission(attemptId,owner=studentToken()){
 const fingerprint=await sessionFingerprint(owner);
 if(!fingerprint||studentToken()!==owner)throw new Error("Student session changed");
 const key="studentSubmission:"+fingerprint+":"+attemptId;
 const snapshot=await dataManager.getExamData(key);
 if(!snapshot)return null;
 const study=await studyRequest("study",undefined,owner);
 const existing=study.history.find(r=>r.attemptId===attemptId);
 if(existing){await dataManager.deleteExamData(key);await dataManager.deleteExamData("studentPending:"+fingerprint+":"+attemptId);return existing;}
 const remote=study.activeExams.find(r=>r.attemptId===attemptId);
 const pending=await dataManager.getExamData("studentPending:"+fingerprint+":"+attemptId);
 const version=pending?.version??snapshot.version;
 const same=samePracticeSnapshot(remote,snapshot);
 let progress=remote;
 if(!same){
   if((remote?.version??0)!==version)throw new Error("Submission conflict — local result retained");
   const result=await studyRequest("practice-progress",{...snapshot,version},owner);
   progress=result.progress;
 }
 const result=await studyRequest("complete-practice",{attemptId,version:progress.version},owner);
 await dataManager.deleteExamData(key);
 await dataManager.deleteExamData("studentPending:"+fingerprint+":"+attemptId);
 return result.record;
}
