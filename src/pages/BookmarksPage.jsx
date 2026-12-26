import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import React,{useEffect,useState} from "react";
import {Link,Navigate,useNavigate} from "react-router-dom";
import {studentToken,studyRequest} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import {sessionFingerprint} from "../services/studentStudyApi";
import "./StudentAccount.css";
import "./StudentDashboard.css";
import "./WrongQuestionsPage.css";
import "./BookmarksPage.css";

export default function BookmarksPage(){
 const [items,setItems]=useState([]),[total,setTotal]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(""),[search,setSearch]=useState(""),[level,setLevel]=useState("all"),[dark,setDark]=useState(false),[selected,setSelected]=useState([]);
 const token=studentToken();
 const navigate=useNavigate();
 const [starting,setStarting]=useState(false);
 useEffect(()=>{
  let active=true;
  setItems([]);setSelected([]);setError("");setBusy(true);
  if(!token)return;
  studyRequest("settings",undefined,token).then(s=>{if(active)setDark(!!s.settings.dark);}).catch(()=>{});
  (async()=>{try{
   const all=[];let offset=0;
   while(true){
    const page=await studyRequest("bookmarks?offset="+offset+"&limit=100",undefined,token);
    if(!active)return;
    all.push(...page.items);offset+=page.items.length;
    if(offset>=page.total||!page.items.length){setItems(all);setTotal(page.total);break;}
   }
  }catch(e){if(active)setError(e.message);}
  finally{if(active)setBusy(false);}})();
  return()=>{active=false;};
 },[token]);
 if(!token)return <Navigate to="/login" replace/>;
 const filtered=items.filter(r=>{const q=r.question;return (level==="all"||String(q?.level)===level)&&[q?.question,q?.section,q?.topic].some(v=>String(v??"").toLowerCase().includes(search.toLowerCase()));});
 const subjects=new Set(items.map(r=>r.question?.subject||r.question?.section).filter(Boolean)).size;
 const topics=new Set(items.map(r=>r.question?.topic).filter(Boolean)).size;
 const remove=async id=>{try{await studyRequest('bookmarks',{questionId:id,saved:false},token);setItems(old=>old.filter(r=>r.questionId!==id));setTotal(n=>Math.max(0,n-1));setSelected(old=>old.filter(x=>x!==id));}catch(e){window.alert(e.message);}};
 const toggle=id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const startPractice=async()=>{
  if(starting)return;
  const questionIds=items.filter(r=>selected.includes(r.questionId)&&r.question).map(r=>r.questionId);
  if(!questionIds.length||questionIds.length>500){setError("Select 1–500 available questions.");return;}
  if(!window.confirm("Start a new practice quiz? Current local quiz will be replaced."))return;
  setStarting(true);
  try{
   const fingerprint=await sessionFingerprint(token);
   const recovered=await studyRequest("saved-practice",{source:"bookmarks",questionIds},token);
   if(!fingerprint||studentToken()!==token)throw new Error("Student session changed");
   const questions=recovered.questions;
   if(!Array.isArray(questions)||questions.length!==questionIds.length)throw new Error("Incomplete question response");
   for(const [key,value] of [["practiceMode",true],["retryMode",false],["enableDrawing",false],["quizTime",questions.length]]){
    if(!await dataManager.setUserSetting(key,value))throw new Error("Could not save practice settings");
   }
   if(!await dataManager.setExamData("finalQuiz",questions)||!await dataManager.setFileImageMap(recovered.fileImageMap||{})||!await dataManager.setExamData("examState",{answers:{},review:{},current:0,fiftyFiftyUsed:{}})||!await dataManager.setExamData("examMeta",{startedAt:Date.now(),studentAttemptId:crypto.randomUUID(),studentVersion:0,studentSession:fingerprint}))throw new Error("Could not save practice quiz");
   navigate("/exam");
  }catch(e){window.alert(e.message);}finally{setStarting(false);}
 };
 const allSelected=filtered.length>0&&filtered.every(r=>selected.includes(r.questionId));
 return <main className={"vn-account vn-wrong "+(dark?"vn-dark":"")}>
 <StudentHeader title="Bookmarks" icon="bookmark" dark={dark} onTheme={()=>setDark(v=>!v)}/>
 <section className="vn-panel">
 <div className="vn-wrong-stats">{[[total,"Saved","blue"],[subjects,"Subjects","purple"],[topics,"Topics","green"]].map(([n,label,color])=><div key={label} className={color}><strong>{n}</strong><StudentIcon name={label==="Saved"?"bookmark":label==="Subjects"?"book":label==="Topics"?"grid":label==="Mastered"?"target":label==="To Practice"?"play":"wrong"}/><small>{label}</small></div>)}</div>
 <label>Search questions<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Subject, topic or question"/></label>
 <div className="vn-wrong-filters">{[["all","All"],["0","Easy"],["1","Medium"],["2","Hard"]].map(([v,label])=><button key={v} aria-pressed={level===v} onClick={()=>setLevel(v)}>{label}</button>)}</div>
 {busy?<p role="status">Loading your questions…</p>:error?<p role="alert">{error}</p>:<>
 <label className="vn-wrong-select"><input type="checkbox" checked={allSelected} onChange={()=>setSelected(old=>allSelected?old.filter(id=>!filtered.some(r=>r.questionId===id)):[...new Set([...old,...filtered.map(r=>r.questionId)])])}/> Select all ({selected.length} selected)</label>
 {!filtered.length&&<p>No matching saved questions.</p>}
 {filtered.map(r=><article key={r.questionId} className="vn-wrong-card">
 <div className="vn-wrong-head"><label><input type="checkbox" checked={selected.includes(r.questionId)} onChange={()=>toggle(r.questionId)}/> {r.question?.topic||r.question?.section||"Question"}</label><button type="button" onClick={()=>remove(r.questionId)} aria-label="Remove bookmark"><StudentIcon name="bookmark" size={16}/> Saved</button></div>
 <div className="vn-question-meta">{r.savedAt&&<span>Saved {new Date(r.savedAt).toLocaleDateString("en-IN")}</span>}<span>{r.question?.subject||r.question?.section||"General"}</span><span className={"vn-level level-"+r.question?.level}>{["Easy","Medium","Hard"][r.question?.level]||"Unknown"}</span></div><p className="vn-question-text">{r.question?.question||"Original question unavailable"}</p>
 {r.question&&<details><summary>Show Answer</summary>{r.question.options.map((o,i)=><div key={i} className={i===r.question.answer?"vn-correct":""}>{String.fromCharCode(65+i)}. {o}</div>)}{r.question.explanation&&<p className="vn-explanation">{r.question.explanation}</p>}</details>}
 </article>)}
 
 <button className="vn-primary" disabled={starting||!items.some(r=>selected.includes(r.questionId)&&r.question)} onClick={startPractice}>{starting?"Starting…":"Practice Bookmarks ("+selected.length+")"}</button>
 </>}
 </section></main>;
}
