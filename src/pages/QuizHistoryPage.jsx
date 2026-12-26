import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {loadStudy,studentToken,studyRequest,sessionFingerprint} from "../services/studentStudyApi";
import "./StudentDashboard.css";
import SubjectPerformance from "../components/SubjectPerformance";
import dataManager from "../utils/dataManager";
export default function QuizHistoryPage(){
 const navigate=useNavigate(),[rows,setRows]=useState(null),[error,setError]=useState(""),[search,setSearch]=useState(""),[sort,setSort]=useState("latest"),[mode,setMode]=useState("all");
 useEffect(()=>{let active=true;if(!studentToken()){navigate("/login",{replace:true});return;}loadStudy().then(d=>{if(active)setRows(d.history||[]);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
 const [detail,setDetail]=useState(null),[busy,setBusy]=useState(false);
 async function openResult(id){
  setBusy(true);setError("");try{setDetail(await studyRequest("history/"+encodeURIComponent(id)));}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function retake(id){
  if(!window.confirm("Start a new practice attempt? This replaces the current local quiz."))return;
  setBusy(true);setError("");
  try{
   const owner=studentToken(),fingerprint=await sessionFingerprint(owner);
   const recovered=await studyRequest("history/"+encodeURIComponent(id),undefined,owner);
   if(!fingerprint||studentToken()!==owner)throw new Error("Session changed");
   const questions=recovered.questions;
   const writes=await Promise.all([dataManager.setUserSetting("practiceMode",true),dataManager.setUserSetting("retryMode",false),dataManager.setUserSetting("enableDrawing",false),dataManager.setUserSetting("quizTime",questions.length),dataManager.setExamData("finalQuiz",questions),dataManager.setFileImageMap(recovered.fileImageMap||{}),dataManager.setExamData("examState",{answers:{},current:0,review:{},fiftyFiftyUsed:{}}),dataManager.setExamData("examMeta",{startedAt:Date.now(),studentAttemptId:crypto.randomUUID(),studentVersion:0,studentSession:fingerprint})]);
   if(writes.some(v=>v===false))throw new Error("Local quiz setup failed");
   navigate("/exam");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const all=rows||[],scores=all.filter(r=>r.scoreVerified&&Number.isFinite(r.scorePercent)).map(r=>r.scorePercent);
 const filtered=all.filter(r=>(mode==="all"||r.mode===mode)&&[r.attemptId,r.mode,new Date(r.completedAt).toLocaleDateString("en-IN")].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==="best"?(b.scorePercent??-1)-(a.scorePercent??-1):sort==="oldest"?a.completedAt-b.completedAt:b.completedAt-a.completedAt);
 return <main className="sd"><header><Link to="/dashboard">← Dashboard</Link><strong>Quiz History</strong></header><section><div className="sd-grid">{[[all.length,"Tests","lavender"],[scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length)+"%":"—","Average score","green"],[scores.length?Math.max(...scores)+"%":"—","Best score","orange"]].map(([v,l,c])=><div key={l} className={"sd-tile "+c}><strong>{rows?v:"—"}</strong><span>{l}</span></div>)}</div><div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"16px 0"}}><input aria-label="Search history" placeholder="Search date or attempt" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="all">All</option><option value="practice">Practice</option><option value="mock">Mock Test</option></select><select aria-label="Sort" value={sort} onChange={e=>setSort(e.target.value)}><option value="latest">Latest first</option><option value="oldest">Oldest first</option><option value="best">Best score</option></select></div>{error&&<p role="alert">{error}</p>}{!rows&&!error&&<p>Loading history…</p>}{rows&&!filtered.length&&<p>No matching quizzes.</p>}{filtered.map(r=><details key={r.attemptId} style={{background:"white",border:"1px solid #e0e3eb",borderRadius:10,padding:14,marginBottom:10}}><summary><b>{r.mode==="mock"?"Mock Test":"Practice Quiz"}</b> · {new Date(r.completedAt).toLocaleDateString("en-IN")} · {r.scoreVerified?r.scorePercent+"%":"Score unavailable"}</summary><p>{r.total} questions · {r.answered} answered</p><div className="sd-grid">{[["Correct",r.correct,"green"],["Wrong",r.wrong,"red"],["Skipped",r.skipped,"orange"],["Accuracy",r.accuracy===undefined?"—":r.accuracy+"%","blue"]].map(([l,v,c])=><div key={l} className={"sd-tile "+c}><strong>{v??"—"}</strong>{l}</div>)}</div><SubjectPerformance history={[r]}/><small>Attempt: {r.attemptId}</small><div style={{display:"flex",gap:8,marginTop:12}}><button disabled={busy} onClick={()=>openResult(r.attemptId)}>View Result</button><button disabled={busy} onClick={()=>retake(r.attemptId)}>Retake Quiz</button></div></details>)}{detail&&<section aria-label="Historical result"><button onClick={()=>setDetail(null)}>Close result</button><h3>Historical Result</h3><p>Stored score: {detail.record.scoreVerified?detail.record.scorePercent+"%":"Unavailable"}. Question content is recovered from the current bank.</p>{detail.questions.map((q,i)=><article key={q.questionId} style={{padding:12,borderBottom:"1px solid #e0e3eb"}}><b>{i+1}. {q.question}</b>{q.options.map((o,j)=><p key={j} style={{fontWeight:j===q.answer||j===detail.record.answers[i]?700:400}}>{o}{j===q.answer?" ✓ Correct":""}{j===detail.record.answers[i]?" · Your answer":""}</p>)}{detail.record.answers[i]===null&&<p>Skipped</p>}</article>)}</section>}</section></main>;
}
