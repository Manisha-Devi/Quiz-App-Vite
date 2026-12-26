import React from "react";
export default function SubjectPerformance({history=[]}){
 const subjects=new Map();
 for(const record of history){
  for(const row of record.breakdown||[]){
   const subject=subjects.get(row.subject)||{correct:0,wrong:0,skipped:0,topics:new Map()};
   const topic=subject.topics.get(row.topic)||{correct:0,wrong:0,skipped:0};
   for(const k of ["correct","wrong","skipped"]){subject[k]+=row[k]||0;topic[k]+=row[k]||0;}
   subject.topics.set(row.topic,topic);subjects.set(row.subject,subject);
  }
 }
 const accuracy=r=>r.correct+r.wrong?Math.round(r.correct/(r.correct+r.wrong)*100):null;
 const bar=r=><div style={{height:8,background:"#e0e3eb",borderRadius:5,overflow:"hidden"}}><div style={{width:(accuracy(r)??0)+"%",height:"100%",background:"#7664cf"}}/></div>;
 return <div><h3>Subject Performance</h3>{!subjects.size&&<p>Subject statistics will appear after completing a new scored quiz.</p>}{[...subjects].sort((a,b)=>(accuracy(b[1])??-1)-(accuracy(a[1])??-1)).map(([name,r])=><details key={name} className="sd-tool lavender" style={{marginBottom:10}}><summary><b>{name}</b> · {accuracy(r)===null?"—":accuracy(r)+"%"}</summary>{bar(r)}<small>{r.correct} correct · {r.wrong} wrong · {r.skipped} skipped</small>{[...r.topics].map(([topic,t])=><div key={topic} style={{marginTop:10}}><b>{topic}</b> · {accuracy(t)===null?"—":accuracy(t)+"%"}{bar(t)}<small>{t.correct} correct / {t.correct+t.wrong} attempted</small></div>)}</details>)}{history.some(r=>!Array.isArray(r.breakdown))&&<small>Older quizzes without subject breakdown are excluded.</small>}</div>;
}
