import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import React,{useEffect,useState} from "react";
import {useNavigate} from "react-router-dom";
import {studentToken,sessionFingerprint,studyRequest} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import {shuffleAnswerOptions} from "../utils/shuffleAnswerOptions";
import "./StudentDashboard.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
const round=n=>Number(n.toFixed(2));
const capacity=f=>Math.max(0,Math.min(500,Math.trunc(Number(f.questionCount)||0),[0,1,2].reduce((n,l)=>n+Math.max(0,Math.trunc(Number(f.levelCounts?.[l])||0)),0)));
const banksFor=(files,pattern)=>files.filter(f=>pattern==="Custom"||f.metadata?.exams?.includes(pattern));
const maxQuestions=files=>Math.min(500,files.reduce((n,f)=>n+capacity(f),0));
function allocate(files,target){
 const next=Object.fromEntries(files.map(f=>[f.filename,0]));
 let remaining=Math.min(Math.max(0,Math.trunc(target)),maxQuestions(files));
 while(remaining>0){for(const f of files){if(remaining===0)break;if(next[f.filename]<capacity(f)){next[f.filename]++;remaining--;}}}
 return next;
}
export default function MockTestSetup(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[counts,setCounts]=useState({}),[step,setStep]=useState(1),[pattern,setPattern]=useState("JKSSB JA"),[duration,setDuration]=useState(60),[marks,setMarks]=useState(1),[penalty,setPenalty]=useState(.25),[shuffle,setShuffle]=useState(true),[review,setReview]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false),[sectional,setSectional]=useState(false),[minutes,setMinutes]=useState({}),[dark,setDark]=useState(false),[editing,setEditing]=useState(null),[draft,setDraft]=useState(""),[loaded,setLoaded]=useState(false);
 useEffect(()=>{if(!studentToken()){navigate("/login",{replace:true});return;}let active=true;studyRequest("settings").then(s=>{if(active)setDark(!!s.settings.dark);}).catch(()=>{});fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000)}).then(async r=>{if(!r.ok)throw new Error("Question bank unavailable");return r.json();}).then(d=>{if(active){const next=d.files||[];const first=next.some(f=>f.metadata?.exams?.includes("JKSSB JA"))?"JKSSB JA":"Custom";setFiles(next);setPattern(first);setCounts(allocate(banksFor(next,first),80));setLoaded(true);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
 const available=banksFor(files,pattern),total=available.reduce((s,f)=>s+(counts[f.filename]||0),0),limit=maxQuestions(available),totalMarks=round(total*marks);
 const activeFiles=available.filter(f=>counts[f.filename]>0);
 const allocated=activeFiles.reduce((s,f)=>s+(minutes[f.filename]||0),0);
 const valid=(!sectional||(allocated===duration&&activeFiles.every(f=>Number.isInteger(minutes[f.filename])&&minutes[f.filename]>0)))&&Number.isInteger(duration)&&duration>=1&&duration<=300&&total>=1&&total<=limit&&activeFiles.every(f=>Number.isInteger(counts[f.filename])&&counts[f.filename]<=capacity(f))&&totalMarks>=.5&&totalMarks<=2000&&Number.isFinite(penalty)&&penalty>=0&&penalty<=10;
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
 const cards=[
  {label:"Questions",value:total,color:"lavender",icon:"book",min:1,max:limit,step:5,integer:true},
  {label:"Minutes",value:duration,color:"blue",icon:"history",min:1,max:300,step:5,integer:true},
  {label:"Total Marks",value:totalMarks,color:"green",icon:"target",min:.5,max:2000,step:1,integer:false},
  {label:"Negative Marks",value:penalty,color:"red",icon:"wrong",min:0,max:10,step:.25,integer:false}
 ];
 const selectedCard=editing===null?null:cards[editing];
 const draftValue=Number(draft);
 const canSave=!!selectedCard&&draft.trim()!==""&&Number.isFinite(draftValue)&&draftValue>=selectedCard.min&&draftValue<=selectedCard.max&&(!selectedCard.integer||Number.isInteger(draftValue))&&round(draftValue)===draftValue&&(editing!==0||round(draftValue*marks)>=.5&&round(draftValue*marks)<=2000)&&(editing!==2||total>0);
 const openEdit=i=>{setDraft(String(cards[i].value));setEditing(i);};
 const changePattern=p=>{setPattern(p);setCounts(allocate(banksFor(files,p),total||80));setMinutes({});setEditing(null);};
 const saveEdit=()=>{
  if(!canSave)return;
  if(editing===0){setCounts(allocate(available,draftValue));setMinutes({});}
  if(editing===1)setDuration(draftValue);
  if(editing===2)setMarks(draftValue/total);
  if(editing===3)setPenalty(draftValue);
  setEditing(null);
 };
 const shiftDraft=delta=>setDraft(String(round(Math.min(selectedCard.max,Math.max(selectedCard.min,(Number.isFinite(draftValue)?draftValue:selectedCard.min)+delta*selectedCard.step)))));
 const changeCount=(filename,n,max)=>{setCounts(old=>({...old,[filename]:Math.max(0,Math.min(max,Math.trunc(Number(n)||0),500-available.reduce((sum,f)=>sum+(f.filename===filename?0:old[f.filename]||0),0)))}));};
 const adjust=(filename,delta,max)=>changeCount(filename,(counts[filename]||0)+delta,max);
 const numberChoice=(label,options,value,setter)=><div className="vn-field"><b>{label}</b><div className="vn-choice-row">{options.map(x=><button type="button" key={x} aria-pressed={value===x} onClick={()=>setter(x)}>{x===0?"None":x}</button>)}</div></div>;
 return <main className={"sd vn-mock "+(dark?"sd-dark":"")}><StudentHeader title="Mock Test" icon="test" dark={dark} onTheme={()=>setDark(v=>!v)}/><section>
 <div className="vn-stepper">{["Exam","Settings","Sections"].map((label,i)=><div key={label} className={step>=i+1?"active":""}><span>{i+1}</span><small>{label}</small></div>)}</div>
 {error&&<p className="sd-error" role="alert">{error}</p>}
 <div className="vn-mock-panel">
 {step===1?<><h2>Select Exam</h2><select className="vn-mock-exam-select" aria-label="Select Exam" value={pattern} disabled={!loaded||busy} onChange={e=>changePattern(e.target.value)}>{patterns.map(p=><option key={p} value={p}>{p}</option>)}</select>{!loaded&&<p className="sd-muted">Loading exam choices…</p>}{loaded&&!limit&&<p className="sd-muted">No categorized questions available for this exam.</p>}</>:step===2?<><h2>Exam Settings</h2><div className="vn-field"><b>Duration (minutes)</b><div className="vn-counter"><button aria-label="Decrease duration" onClick={()=>setDuration(n=>Math.max(1,n-5))}>−</button><input aria-label="Duration in minutes" type="number" min="1" max="300" value={duration} onChange={e=>setDuration(Number(e.target.value))}/><button aria-label="Increase duration" onClick={()=>setDuration(n=>Math.min(300,n+5))}>+</button></div></div>{numberChoice("Marks per correct answer",[.5,1,2,4],marks,setMarks)}{![.5,1,2,4].includes(marks)&&<p className="sd-muted">Custom marks per question: {Number(marks.toFixed(6))}</p>}{numberChoice("Negative marking",[0,.25,.5,1],penalty,setPenalty)}{![0,.25,.5,1].includes(penalty)&&<p className="sd-muted">Custom negative marks: {penalty}</p>}<div className="vn-toggle-list">{[[shuffle,setShuffle,"Shuffle Options"],[review,setReview,"Mark for Review"],[sectional,setSectional,"Sectional Timer"]].map(([v,set,label])=><label key={label}><span>{label}</span><input type="checkbox" checked={v} onChange={e=>set(e.target.checked)}/></label>)}<label><span>Automatic Submission</span><input type="checkbox" checked disabled/></label></div><p className="sd-muted">No hints or lifelines in Mock Test.</p></>:<><h2>Section Configuration</h2><p className="sd-muted">Set the number of questions from each available bank.</p>{available.map(f=><div className="vn-mock-section" key={f.filename}><div className="vn-section-title"><StudentIcon name="book"/><b>{f.metadata?.title||f.filename}</b></div><small>Available: {capacity(f)} questions</small><div className="vn-counter"><button aria-label={"Remove five "+f.filename} onClick={()=>adjust(f.filename,-5,capacity(f))}>−</button><input aria-label={"Question count "+f.filename} type="number" min="0" max={capacity(f)} value={counts[f.filename]||0} onChange={e=>changeCount(f.filename,e.target.value,capacity(f))}/><button aria-label={"Add five "+f.filename} onClick={()=>adjust(f.filename,5,capacity(f))}>+</button></div>{sectional&&counts[f.filename]>0&&<label className="vn-section-time">Section minutes <input aria-label={"Minutes "+f.filename} type="number" min="1" max={duration} value={minutes[f.filename]||0} onChange={e=>setMinutes(old=>({...old,[f.filename]:Math.max(0,Math.trunc(Number(e.target.value)||0))}))}/></label>}</div>)}{sectional&&<p className={allocated===duration?"vn-valid":"sd-error"}>Allocated: {allocated}/{duration} minutes</p>}{!available.length&&<p>No question banks match.</p>}</>}
 </div><div className="sd-grid sd-stats vn-mock-stats">{cards.map((card,i)=><button type="button" key={card.label} className={"sd-tile vn-mock-edit-card "+card.color} aria-label={"Edit "+card.label+": "+card.value} aria-expanded={editing===i} disabled={busy||!loaded||(i===0&&!limit)||(i===2&&!total)} onClick={()=>openEdit(i)}><small className="vn-mock-pencil" aria-hidden="true">✎</small><strong>{card.value}</strong><StudentIcon name={card.icon}/><span>{card.label}</span></button>)}</div>
 {selectedCard&&<div className="vn-mock-panel vn-mock-editor" role="group" aria-labelledby="vn-edit-label"><div className="vn-mock-edit-head"><h2 id="vn-edit-label">Edit {selectedCard.label}</h2><button type="button" aria-label="Close editor" onClick={()=>setEditing(null)}>×</button></div><div className="vn-counter"><button type="button" aria-label="Decrease value" onClick={()=>shiftDraft(-1)}>−</button><input autoFocus aria-label={selectedCard.label} type="number" min={selectedCard.min} max={selectedCard.max} step={selectedCard.integer?1:.01} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")saveEdit();if(e.key==="Escape")setEditing(null);}}/><button type="button" aria-label="Increase value" onClick={()=>shiftDraft(1)}>+</button></div>{editing===3&&numberChoice("Quick values",[0,.25,.5,1],draftValue,v=>setDraft(String(v)))}<p className="sd-muted">{editing===0?"Questions will be distributed across available sections; you can adjust them in Step 3.":editing===2?"Marks per correct answer = total marks ÷ questions.":editing===3?"Deduction per incorrect answer.":"Total exam duration in minutes."}</p><small>Allowed: {selectedCard.min}–{selectedCard.max}</small>{!canSave&&<p className="sd-error" role="status">Enter a valid value within the allowed range and scoring limits.</p>}<div className="vn-step-actions"><button type="button" onClick={()=>setEditing(null)}>Cancel</button><button type="button" className="sd-primary" disabled={!canSave} onClick={saveEdit}>Save</button></div></div>}
 {total>0&&(totalMarks<.5||totalMarks>2000)&&<p className="sd-error">Total marks must be between 0.5 and 2000.</p>}
 {step===3&&<p className="sd-muted">Skipped answers score zero. Only answers received before the server deadline count in cloud marks.</p>}
 <div className="vn-step-actions">{step>1&&<button disabled={busy} onClick={()=>{setEditing(null);setStep(s=>s-1);}}>Back</button>}{step<3?<button className="sd-primary" onClick={()=>setStep(s=>s+1)} disabled={busy||!loaded||editing!==null||!limit||total<1||totalMarks<.5||totalMarks>2000||!Number.isInteger(duration)||duration<1||duration>300}>Next <StudentIcon name="arrow"/></button>:<button className="sd-primary" disabled={!valid||busy||editing!==null} onClick={start}><StudentIcon name="play"/>{busy?"Starting…":"Start Mock Test"}</button>}</div></section></main>;
}
