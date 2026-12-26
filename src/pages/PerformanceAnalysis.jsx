import StudentIcon from "../components/StudentIcon";
import {StudentHeader,StudentBottomNav} from "../components/StudentNavigation";
import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {loadStudy,studentToken,studyRequest,sessionFingerprint} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import SubjectPerformance from "../components/SubjectPerformance";
import "./StudentDashboard.css";
import "./PerformanceAnalysis.css";
const sum=(rows,key)=>rows.reduce((n,r)=>n+(Number.isFinite(r[key])?r[key]:0),0);
const accuracy=r=>r.correct+r.wrong?Math.round(r.correct/(r.correct+r.wrong)*100):null;
const pct=n=>n===null?"—":n+"%";
export default function PerformanceAnalysis(){
 const navigate=useNavigate(),[data,setData]=useState(null),[mode,setMode]=useState("all"),[days,setDays]=useState(7),[dark,setDark]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{let active=true;if(!studentToken()){navigate("/login",{replace:true});return;}Promise.all([loadStudy(),studyRequest("settings")]).then(([d,s])=>{if(active){setData(d);setDark(!!s.settings.dark);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
 const now=Date.now(),history=(data?.history||[]).filter(r=>(mode==="all"||r.mode===mode)&&(!days||r.completedAt>=now-days*86400000));
 const scored=history.filter(r=>r.scoreVerified&&Number.isFinite(r.correct)&&Number.isFinite(r.wrong)&&Number.isFinite(r.skipped)),correct=sum(scored,"correct"),wrong=sum(scored,"wrong"),skipped=sum(scored,"skipped"),attempted=correct+wrong,total=attempted+skipped;
 const timed=scored.filter(r=>Number.isFinite(r.durationSeconds)&&r.durationSeconds>=0&&r.answered>0),avg=timed.length?Math.round(sum(timed,"durationSeconds")/sum(timed,"answered")):null;
 const topics=new Map(),levels=new Map();
 for(const r of scored){
  for(const b of r.breakdown||[]){const k=JSON.stringify([b.subject,b.topic]),v=topics.get(k)||{subject:b.subject,topic:b.topic,correct:0,wrong:0};v.correct+=b.correct||0;v.wrong+=b.wrong||0;topics.set(k,v);}
  for(const b of r.difficulty||[]){const v=levels.get(b.level)||{correct:0,wrong:0};v.correct+=b.correct||0;v.wrong+=b.wrong||0;levels.set(b.level,v);}
 }
 const ranked=[...topics.values()].filter(t=>t.correct+t.wrong>=3).sort((a,b)=>accuracy(a)-accuracy(b)),weak=ranked.filter(t=>accuracy(t)<60).slice(0,5),strong=ranked.filter(t=>accuracy(t)>=80).slice(-5).reverse();
 const trend=[...scored].sort((a,b)=>a.completedAt-b.completedAt).slice(-15);
 const donut=total?"conic-gradient(#22c55e 0 "+correct/total*100+"%, #ef4444 "+correct/total*100+"% "+attempted/total*100+"%, #f59e0b "+attempted/total*100+"% 100%)":"#cbd5e1";
 async function practice(){
  if(!weak.length||busy||!window.confirm("Practice weak topics? This replaces your current local quiz."))return;
  setBusy(true);setError("");
  try{
   const owner=studentToken(),fingerprint=await sessionFingerprint(owner);
   const result=await studyRequest("weak-topic-practice",{topics:weak.map(({subject,topic})=>({subject,topic})),mode,days},owner);
   if(!fingerprint||studentToken()!==owner)throw new Error("Student session changed");
   const questions=result.questions;
   for(const [k,v] of [["practiceMode",true],["retryMode",false],["enableDrawing",false],["quizTime",questions.length]])if(!await dataManager.setUserSetting(k,v))throw new Error("Could not save settings");
   if(!await dataManager.setExamData("finalQuiz",questions)||!await dataManager.setFileImageMap(result.fileImageMap||{})||!await dataManager.setExamData("examState",{answers:{},current:0,review:{},fiftyFiftyUsed:{}})||!await dataManager.setExamData("examMeta",{startedAt:Date.now(),studentAttemptId:crypto.randomUUID(),studentVersion:0,studentSession:fingerprint}))throw new Error("Could not save practice quiz");
   navigate("/exam");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const topicCard=(rows,title,c)=><div className={"sd-tool "+c}><b>{title}</b>{rows.length?rows.map(t=><small key={JSON.stringify([t.subject,t.topic])}>{t.subject} · {t.topic} — {pct(accuracy(t))} ({t.correct+t.wrong} attempted)</small>):<small>Not enough qualifying data</small>}</div>;
 return <main className={"sd pa "+(dark?"sd-dark":"")}><StudentHeader title="Detailed Analysis" icon="chart" dark={dark} onTheme={()=>setDark(v=>!v)}/><section>
 <h2>Your Performance</h2><div className="pa-filters"><select aria-label="Quiz type" value={mode} onChange={e=>setMode(e.target.value)}><option value="all">All Tests</option><option value="practice">Practice</option><option value="mock">Mock Test</option></select>{[[7,"7 Days"],[30,"30 Days"],[0,"All Time"]].map(([v,l])=><button key={v} aria-pressed={days===v} onClick={()=>setDays(v)}>{l}</button>)}</div>
 {error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Loading your performance…</p>}{data&&<>
 <div className="sd-grid sd-stats">{[[history.length,"Tests Completed","lavender"],[sum(history,"answered"),"Questions Attempted","blue"],[pct(accuracy({correct,wrong})),"Accuracy","green"],[avg===null?"—":avg+"s","Avg elapsed / answer","orange"]].map(([v,l,c])=><div className={"sd-tile "+c} key={l}><strong>{v}</strong><StudentIcon name={l==="Tests Completed"?"test":l==="Questions Attempted"?"book":l==="Accuracy"?"target":"history"}/><span>{l}</span></div>)}</div>
 <h3>Performance Trend</h3><div className="pa-chart">{trend.length?<svg viewBox="0 0 300 120" role="img" aria-label="Accuracy trend for last scored attempts"><path d="M20 10 V110 H290 M20 60 H290 M20 10 H290" stroke="#aab1bf" fill="none" strokeDasharray="3 3"/><polyline points={trend.map((r,i)=>[20+i*270/Math.max(1,trend.length-1),110-(accuracy(r)??0)].join(",")).join(" ")} stroke="#7664cf" strokeWidth="3" fill="none"/>{trend.map((r,i)=><circle key={r.attemptId} cx={20+i*270/Math.max(1,trend.length-1)} cy={110-(accuracy(r)??0)} r="4" fill="#7664cf"><title>{new Date(r.completedAt).toLocaleDateString("en-IN")} · {pct(accuracy(r))}</title></circle>)}</svg>:<p>No scored quizzes for this period.</p>}<small>Last {trend.length} scored attempts · accuracy, not marks</small></div>
 <h3>Answer Analysis</h3><div className="pa-answer"><div className="pa-donut" style={{background:donut}}><span>{pct(accuracy({correct,wrong}))}</span></div><div>{[[correct,"Correct","#22c55e"],[wrong,"Incorrect","#ef4444"],[skipped,"Skipped","#f59e0b"]].map(([n,l,c])=><p key={l}><span style={{color:c}}>●</span> {l}: <b>{n}</b></p>)}</div></div>
 <SubjectPerformance history={scored}/>
 <h3>Difficulty Performance</h3>{["Easy","Medium","Hard","Unknown"].map(l=>{const r=levels.get(l);return r?<div className={"sd-tool "+(l==="Easy"?"green":l==="Hard"?"red":"orange")} key={l} style={{marginBottom:8}}><b>{l} · {pct(accuracy(r))}</b><progress max="100" value={accuracy(r)??0}/><small>{r.correct} correct / {r.correct+r.wrong} attempted</small></div>:null;})}{!levels.size&&<p>No saved difficulty breakdown yet.</p>}
 <h3>Speed Analysis</h3><p>{avg===null?"No measured test durations available.":avg+" seconds average elapsed time per answered question, across "+timed.length+" timed tests."}</p><small>Elapsed exam time includes navigation and idle time; individual question speed is not measured.</small>
 <h3>Strong & Weak Topics</h3><div className="sd-grid">{topicCard(strong,"Strong Topics","green")}{topicCard(weak,"Weak Topics","red")}</div><p><small>Strong ≥80%, weak below 60%, minimum 3 answered questions per topic. Older records may lack analytics.</small></p>
 <button className="sd-primary" disabled={!weak.length||busy} onClick={practice}>{busy?"Starting…":"Practice Weak Topics →"}</button><p>Cloud history loaded · {history.length-scored.length} unscored attempts excluded from accuracy.</p></>}
 </section><StudentBottomNav/></main>;
}
