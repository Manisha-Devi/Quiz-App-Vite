const base=(import.meta.env.VITE_API_BASE_URL||"").replace(/\/$/,"");
const key="vidyaneer.student.session";
export function studentToken(){return sessionStorage.getItem(key)||localStorage.getItem(key);}
export async function studyRequest(path,body,expectedToken=studentToken()){
 if(!expectedToken||studentToken()!==expectedToken) throw new Error("Student session changed");
 const response=await fetch(base+"/api/auth/"+path,{method:body===undefined?"GET":"POST",headers:{"Authorization":"Bearer "+expectedToken,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 if(studentToken()!==expectedToken) throw new Error("Student session changed");
 if(!response.ok){const error=new Error("Study sync failed ("+response.status+")");error.status=response.status;throw error;}
 return response.status===204?null:response.json();
}
export const loadStudy=()=>studyRequest("study");
export const saveBookmark=(questionId,saved)=>studyRequest("bookmarks",{questionId,saved});
export const discardPractice=attemptId=>studyRequest("discard-practice",{attemptId});
export function createProgressSync(attemptId,questionIds,initialVersion=0,optionOrders){
 const owner=studentToken();
 let version=initialVersion,queue=Promise.resolve(),conflicted=false;
 return {save(answers,currentIndex,reviewFlags,fiftyFiftyFlags,hiddenOptions){
  const snapshot={attemptId,questionIds:[...questionIds],answers:[...answers],currentIndex,...(reviewFlags?{reviewFlags:[...reviewFlags]}:{}),...(hiddenOptions?{hiddenOptions:hiddenOptions.map(v=>Array.isArray(v)?[...v]:null)}:{}),...(fiftyFiftyFlags?{fiftyFiftyFlags:[...fiftyFiftyFlags]}:{}),...(optionOrders?{optionOrders:optionOrders.map(order=>[...order])}:{})};
  const job=queue.then(async()=>{
   if(conflicted)throw new Error("Reload saved progress before syncing");
   try{
    const result=await studyRequest("practice-progress",{...snapshot,version},owner);
    version=result.progress.version;return result.progress;
   }catch(error){if(error.status===409)conflicted=true;throw error;}
  });
  queue=job.catch(()=>{});return job;
 }};
}

export async function sessionFingerprint(value=studentToken()){if(!value)return null;return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");}
