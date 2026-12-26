import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
test("Lost progress response recovers only exact snapshot; conflicts retain pending records",async()=>{
 const data=new Map(),token="test-session";
 const storage={getItem:()=>token};
 Object.defineProperty(globalThis,"sessionStorage",{value:storage,configurable:true});
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
 globalThis.__recoveryData={setExamData:async(k,v)=>{data.set(k,v);return true;},deleteExamData:async k=>{data.delete(k);return true;},getExamData:async k=>data.get(k)};
 const raw=await fs.readFile(new URL("../src/services/studentStudyApi.js",import.meta.url),"utf8");
 const source=raw.replace('import dataManager from "../utils/dataManager";','const dataManager=globalThis.__recoveryData;').replace('import.meta.env.VITE_API_BASE_URL','"https://test.invalid"');
 const {createProgressSync,samePracticeSnapshot}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const realFetch=globalThis.fetch;
 const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
 try{
  let remote,posts=0;
  globalThis.fetch=async(url,opts)=>{
   if(url.endsWith("/practice-progress")){
    posts++;const body=JSON.parse(opts.body);
    if(posts===1){remote={...body,mode:"practice",version:1};throw new Error("Connection dropped after commit");}
    return response({error:"Conflict"},409);
   }
   if(url.endsWith("/study"))return response({history:[],activeExams:[remote]});
   throw Error("Unexpected request");
  };
  const sync=createProgressSync("a",["q1"],0,[[0,1]]);
  await assert.rejects(sync.save([0],0,[false],[false],[null]),/Connection dropped/);
  assert.equal(data.size,1);
  const recovered=await sync.save([0],0,[false],[false],[null]);
  assert.equal(recovered.version,1);assert.equal(data.size,0);
  assert.equal(samePracticeSnapshot(remote,{...remote,answers:[1]}),false);
  assert.equal(samePracticeSnapshot(remote,{...remote,fiftyFiftyFlags:[true]}),false);
  const conflict=createProgressSync("a",["q1"],0,[[0,1]]);
  await assert.rejects(conflict.save([1],0,[false],[false],[null]),/Conflict/);
  assert.equal(data.size,1);
  assert.deepEqual([...data.values()][0].answers,[1]);
 }finally{globalThis.fetch=realFetch;delete globalThis.__recoveryData;}
});
