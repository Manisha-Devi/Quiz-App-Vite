import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {studentToken,sessionFingerprint,studyRequest} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import {shuffleAnswerOptions} from "../utils/shuffleAnswerOptions";
import "./StudentDashboard.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
export default function MockTestSetup(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[counts,setCounts]=useState({}),[step,setStep]=useState(1),[pattern,setPattern]=useState("Custom"),[duration,setDuration]=useState(60),[marks,setMarks]=useState(1),[penalty,setPenalty]=useState(.25),[shuffle,setShuffle]=useState(true),[review,setReview]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false),[sectional,setSectional]=useState(false),[minutes,setMinutes]=useState({});
 useEffect(()=>{if(!studentToken()){navigate("/login",{replace:true});return;}let active=true;fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000)}).then(async r=>{if(!r.ok)throw new Error("Question bank unavailable");return r.json();}).then(d=>{if(active)setFiles(d.files||[]);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
 const available=files.filter(f=>pattern==="Custom"||f.metadata?.exams?.includes(pattern)),total=available.reduce((s,f)=>s+(counts[f.filename]||0),0);
 const activeFiles=available.filter(f=>counts[f.filename]>0);
 const allocated=activeFiles.reduce((s,f)=>s+(minutes[f.filename]||0),0);
 const valid=(!sectional||(allocated===duration&&activeFiles.every(f=>Number.isInteger(minutes[f.filename])&&minutes[f.filename]>0)))&&Number.isInteger(duration)&&duration>=1&&duration<=300&&total>=1&&total<=500;
 async function start(){
  if(!valid||busy)return;
  if(!window.confirm("Start timed mock test? The current local quiz will be replaced."))return;
  setBusy(true);setError("");
  try{
   const owner=studentToken(),fingerprint=await sessionFingerprint(owner);
   const selections=available.filter(f=>counts[f.filename]>0).map(f=>{
    let remaining=counts[f.filename];const levels={};
    for(const level of [0,1,2]){const n=Math.min(remaining,Math.max(0,Number(f.levelCounts?.[level])||0));levels[level]=n;remaining-=n;}
    if(remaining)throw new Error("Not enough categorized questions in "+f.filename);
    return {filename:f.filename,mode:"difficulty",counts:levels};
   });
   const response=await fetch(base+"/api/question-bank/select",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({files:selections}),signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw new Error("Could not select mock questions");
   const result=await response.json();
   if(result.questions?.length!==total)throw new Error("Question count changed; reload and try again");
   if(!fingerprint||studentToken()!==owner)throw new Error("Session changed");
   const questions=shuffle?shuffleAnswerOptions(result.questions):result.questions;
   const sections=sectional?activeFiles.map(f=>({count:counts[f.filename],minutes:minutes[f.filename]})):null;
   // Match section boundaries to selected banks, rather than relying on response order.
   const ordered=activeFiles.flatMap(f=>questions.filter(q=>q.section===f.filename));
   if(sectional&&(ordered.length!==total||activeFiles.some(f=>ordered.filter(q=>q.section===f.filename).length!==counts[f.filename])))throw new Error("Section order could not be verified");
   const quiz=sectional?ordered:questions;
   const {progress,serverNow}=await studyRequest("mock-start",{questionIds:quiz.map(q=>q.questionId),optionOrders:quiz.map(q=>q.originalOptionIndices??q.options.map((_,i)=>i)),duration,marks,penalty,pattern,review,sections},owner);
   for(const [k,v] of [["practiceMode",false],["retryMode",false],["enableDrawing",false],["quizTime",duration],["shuffleAnswerOptions",shuffle]])if(!await dataManager.setUserSetting(k,v))throw new Error("Could not save mock settings");
   if(!await dataManager.setExamData("finalQuiz",quiz)||!await dataManager.setFileImageMap(result.fileImageMap||{})||!await dataManager.setExamData("examState",{answers:{},review:{},current:0,fiftyFiftyUsed:{}})||!await dataManager.setExamData("examMeta",{startedAt:Date.now()-(serverNow-progress.startedAt),mock:{...progress.mock,attemptId:progress.attemptId,session:fingerprint,serverVersion:progress.version,deadline:progress.deadline,serverOffset:serverNow-Date.now()}}))throw new Error("Could not save mock test");
   navigate("/exam");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <main className="sd"><header><Link to="/dashboard">← Dashboard</Link><strong>Mock Test</strong></header><section><p>Step {step} of 3 · {["","Exam Selection","Exam Settings","Section Configuration"][step]}</p>{error&&<p role="alert">{error}</p>}{step===1?<><h2>Select exam</h2><select value={pattern} onChange={e=>{setPattern(e.target.value);setCounts({});}}>{["Custom",...new Set(files.flatMap(f=>f.metadata?.exams||[]).filter(x=>x!=="Custom"))].map(x=><option key={x}>{x}</option>)}</select><p>Custom practice pattern — not an official exam specification.</p></>:step===2?<><h2>Exam settings</h2><label>Duration (minutes) <input type="number" min="1" max="300" value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label><p>Marks per correct answer <select value={marks} onChange={e=>setMarks(Number(e.target.value))}>{[.5,1,2,4].map(x=><option key={x}>{x}</option>)}</select></p><p>Negative marks <select value={penalty} onChange={e=>setPenalty(Number(e.target.value))}>{[0,.25,.5,1].map(x=><option key={x}>{x}</option>)}</select></p><p><label><input type="checkbox" checked={shuffle} onChange={e=>setShuffle(e.target.checked)}/> Shuffle options</label></p><p><label><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/> Mark for review</label></p><p><label><input type="checkbox" checked={sectional} onChange={e=>setSectional(e.target.checked)}/> Sectional timer</label></p><p>Auto-submit enabled. No hints or lifelines.</p></>:<><h2>Section configuration</h2>{available.map(f=><div key={f.filename} className="sd-tool lavender" style={{marginBottom:8}}><b>{f.metadata?.title||f.filename}</b><label>Questions (max {f.questionCount}) <input type="number" min="0" max={Math.min(500,f.questionCount)} value={counts[f.filename]||0} onChange={e=>setCounts(old=>({...old,[f.filename]:Math.max(0,Math.min(500,f.questionCount,Math.trunc(Number(e.target.value)||0)))}))}/></label>{sectional&&counts[f.filename]>0&&<label>Section minutes <input type="number" min="1" max={duration} value={minutes[f.filename]||0} onChange={e=>setMinutes(old=>({...old,[f.filename]:Math.max(0,Math.trunc(Number(e.target.value)||0))}))}/></label>}</div>)}{sectional&&<p>Allocated: {allocated}/{duration} minutes</p>}{!available.length&&<p>No question banks match.</p>}<div className="sd-grid">{[[total,"Questions","lavender"],[duration,"Minutes","blue"],[total*marks,"Maximum marks","green"],[penalty,"Penalty per wrong","red"]].map(([v,l,c])=><div key={l} className={"sd-tile "+c}><strong>{v}</strong>{l}</div>)}</div><p>Skipped questions carry zero marks. Only answers received by the server before the deadline count toward cloud marks.</p></>}<div style={{display:"flex",gap:8,marginTop:16}}>{step>1&&<button disabled={busy} onClick={()=>setStep(s=>s-1)}>Back</button>}{step<3?<button onClick={()=>setStep(s=>s+1)} disabled={step===2&&(!Number.isInteger(duration)||duration<1||duration>300)}>Next →</button>:<button disabled={!valid||busy} onClick={start}>{busy?"Starting…":"Start Mock Test →"}</button>}</div></section></main>;
}
