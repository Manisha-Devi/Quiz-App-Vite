import StudentIcon from "../components/StudentIcon";
import {StudentHeader,StudentBottomNav} from "../components/StudentNavigation";
import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {studentToken,sessionFingerprint,studyRequest} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import {shuffleAnswerOptions} from "../utils/shuffleAnswerOptions";
import "./StudentDashboard.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
export default function MockTestSetup(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[counts,setCounts]=useState({}),[step,setStep]=useState(1),[pattern,setPattern]=useState("Custom"),[duration,setDuration]=useState(60),[marks,setMarks]=useState(1),[penalty,setPenalty]=useState(.25),[shuffle,setShuffle]=useState(true),[review,setReview]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false),[sectional,setSectional]=useState(false),[minutes,setMinutes]=useState({}),[dark,setDark]=useState(false);
 useEffect(()=>{if(!studentToken()){navigate("/login",{replace:true});return;}let active=true;studyRequest("settings").then(s=>{if(active)setDark(!!s.settings.dark);}).catch(()=>{});fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000)}).then(async r=>{if(!r.ok)throw new Error("Question bank unavailable");return r.json();}).then(d=>{if(active)setFiles(d.files||[]);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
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
 const patterns=["Custom",...new Set(files.flatMap(f=>f.metadata?.exams||[]).filter(x=>x!=="Custom"))];
 const adjust=(filename,delta,max)=>setCounts(old=>({...old,[filename]:Math.max(0,Math.min(max,(old[filename]||0)+delta))}));
 const numberChoice=(label,options,value,setter)=><div className="vn-field"><b>{label}</b><div className="vn-choice-row">{options.map(x=><button type="button" key={x} aria-pressed={value===x} onClick={()=>setter(x)}>{x===0?"None":x}</button>)}</div></div>;
 return <main className={"sd vn-mock "+(dark?"sd-dark":"")}><StudentHeader title="Mock Test" icon="test" dark={dark} onTheme={()=>setDark(v=>!v)}/><section>
 <div className="vn-stepper">{["Exam","Settings","Sections"].map((label,i)=><div key={label} className={step>=i+1?"active":""}><span>{i+1}</span><small>{label}</small></div>)}</div>
 {error&&<p className="sd-error" role="alert">{error}</p>}
 <div className="vn-mock-panel">
 {step===1?<><h2>Select Exam Pattern</h2><p className="sd-muted">Choose an exam or create your own pattern.</p><div className="vn-patterns">{patterns.map(p=><label key={p} className={pattern===p?"active":""}><StudentIcon name={p==="Custom"?"grid":"test"} size={24}/><b>{p}</b><input type="radio" name="mock-pattern" checked={pattern===p} onChange={()=>{setPattern(p);setCounts({});}}/></label>)}</div><p className="sd-muted">Custom practice patterns — not official exam specifications.</p></>:step===2?<><h2>Exam Settings</h2><div className="vn-field"><b>Duration (minutes)</b><div className="vn-counter"><button aria-label="Decrease duration" onClick={()=>setDuration(n=>Math.max(1,n-5))}>−</button><input aria-label="Duration in minutes" type="number" min="1" max="300" value={duration} onChange={e=>setDuration(Number(e.target.value))}/><button aria-label="Increase duration" onClick={()=>setDuration(n=>Math.min(300,n+5))}>+</button></div></div>{numberChoice("Marks per correct answer",[.5,1,2,4],marks,setMarks)}{numberChoice("Negative marking",[0,.25,.5,1],penalty,setPenalty)}<div className="vn-toggle-list">{[[shuffle,setShuffle,"Shuffle Options"],[review,setReview,"Mark for Review"],[sectional,setSectional,"Sectional Timer"]].map(([v,set,label])=><label key={label}><span>{label}</span><input type="checkbox" checked={v} onChange={e=>set(e.target.checked)}/></label>)}<label><span>Automatic Submission</span><input type="checkbox" checked disabled/></label></div><p className="sd-muted">No hints or lifelines in Mock Test.</p></>:<><h2>Section Configuration</h2><p className="sd-muted">Set the number of questions from each available bank.</p>{available.map(f=><div className="vn-mock-section" key={f.filename}><div className="vn-section-title"><StudentIcon name="book"/><b>{f.metadata?.title||f.filename}</b></div><small>Available: {f.questionCount} questions</small><div className="vn-counter"><button aria-label={"Remove five "+f.filename} onClick={()=>adjust(f.filename,-5,Math.min(500,f.questionCount))}>−</button><input aria-label={"Question count "+f.filename} type="number" min="0" max={Math.min(500,f.questionCount)} value={counts[f.filename]||0} onChange={e=>setCounts(old=>({...old,[f.filename]:Math.max(0,Math.min(500,f.questionCount,Math.trunc(Number(e.target.value)||0)))}))}/><button aria-label={"Add five "+f.filename} onClick={()=>adjust(f.filename,5,Math.min(500,f.questionCount))}>+</button></div>{sectional&&counts[f.filename]>0&&<label className="vn-section-time">Section minutes <input aria-label={"Minutes "+f.filename} type="number" min="1" max={duration} value={minutes[f.filename]||0} onChange={e=>setMinutes(old=>({...old,[f.filename]:Math.max(0,Math.trunc(Number(e.target.value)||0))}))}/></label>}</div>)}{sectional&&<p className={allocated===duration?"vn-valid":"sd-error"}>Allocated: {allocated}/{duration} minutes</p>}{!available.length&&<p>No question banks match.</p>}</>}
 </div><div className="sd-grid sd-stats vn-mock-stats">{[[total,"Questions","lavender","book"],[duration,"Minutes","blue","history"],[total*marks,"Total Marks","green","target"],[penalty,"Negative Marks","red","wrong"]].map(([v,l,c,i])=><div key={l} className={"sd-tile "+c}><strong>{v}</strong><StudentIcon name={i}/><span>{l}</span></div>)}</div>
 {step===3&&<p className="sd-muted">Skipped answers score zero. Only answers received before the server deadline count in cloud marks.</p>}
 <div className="vn-step-actions">{step>1&&<button disabled={busy} onClick={()=>setStep(s=>s-1)}>Back</button>}{step<3?<button className="sd-primary" onClick={()=>setStep(s=>s+1)} disabled={step===2&&(!Number.isInteger(duration)||duration<1||duration>300)}>Next <StudentIcon name="arrow"/></button>:<button className="sd-primary" disabled={!valid||busy} onClick={start}><StudentIcon name="play"/>{busy?"Starting…":"Start Mock Test"}</button>}</div></section><StudentBottomNav/></main>;
}
