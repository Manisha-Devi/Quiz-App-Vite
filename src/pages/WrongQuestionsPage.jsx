import React,{useEffect,useState} from "react";
import {Link,Navigate} from "react-router-dom";
import {studentToken,studyRequest} from "../services/studentStudyApi";
import "./StudentAccount.css";
import "./WrongQuestionsPage.css";

export default function WrongQuestionsPage(){
 const [items,setItems]=useState([]),[total,setTotal]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(""),[search,setSearch]=useState(""),[level,setLevel]=useState("all"),[dark,setDark]=useState(false),[selected,setSelected]=useState([]);
 const token=studentToken();
 useEffect(()=>{
  let active=true;
  setItems([]);setSelected([]);setError("");setBusy(true);
  if(!token)return;
  (async()=>{try{
   const all=[];let offset=0;
   while(true){
    const page=await studyRequest("wrong-questions?offset="+offset+"&limit=100",undefined,token);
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
 const mastered=items.filter(r=>r.mastered).length;
 const toggle=id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const allSelected=filtered.length>0&&filtered.every(r=>selected.includes(r.questionId));
 return <main className={"vn-account vn-wrong "+(dark?"vn-dark":"")}>
 <header><Link to="/profile">‹ Profile</Link><strong>Wrong Questions</strong><button onClick={()=>setDark(v=>!v)} aria-label="Toggle theme">{dark?"☀":"☾"}</button></header>
 <section className="vn-panel">
 <div className="vn-wrong-stats">{[[total,"Total Wrong","red"],[Math.max(0,total-mastered),"To Practice","orange"],[mastered,"Mastered","green"]].map(([n,label,color])=><div key={label} className={color}><strong>{n}</strong><small>{label}</small></div>)}</div>
 <label>Search questions<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Subject, topic or question"/></label>
 <div className="vn-wrong-filters">{[["all","All"],["0","Easy"],["1","Medium"],["2","Hard"]].map(([v,label])=><button key={v} aria-pressed={level===v} onClick={()=>setLevel(v)}>{label}</button>)}</div>
 {busy?<p role="status">Loading your questions…</p>:error?<p role="alert">{error}</p>:<>
 <label className="vn-wrong-select"><input type="checkbox" checked={allSelected} onChange={()=>setSelected(old=>allSelected?old.filter(id=>!filtered.some(r=>r.questionId===id)):[...new Set([...old,...filtered.map(r=>r.questionId)])])}/> Select all ({selected.length} selected)</label>
 {!filtered.length&&<p>No matching wrong questions.</p>}
 {filtered.map(r=><article key={r.questionId} className="vn-wrong-card">
 <div className="vn-wrong-head"><label><input type="checkbox" checked={selected.includes(r.questionId)} onChange={()=>toggle(r.questionId)}/> {r.question?.topic||r.question?.section||"Question"}</label><small>Wrong {r.wrongCount} times</small></div>
 <p>{r.question?.question||"Original question unavailable"}</p>
 {r.question&&<details><summary>Show Answer</summary>{r.question.options.map((o,i)=><div key={i} className={i===r.question.answer?"vn-correct":i===r.lastWrongAnswer?"vn-incorrect":""}>{String.fromCharCode(65+i)}. {o}</div>)}{r.question.explanation&&<p>{r.question.explanation}</p>}</details>}
 </article>)}
 <p>Mastery: {mastered} / {total}</p><progress max={total||1} value={mastered}/>
 <button className="vn-primary" disabled>Practice Selected ({selected.length}) — coming soon</button>
 </>}
 </section></main>;
}
