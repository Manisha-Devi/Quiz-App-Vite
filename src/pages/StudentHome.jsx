import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {studentToken,studyRequest} from "../services/studentStudyApi";
import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import dataManager from "../utils/dataManager";
import "./StudentDashboard.css";
import "./StudentHome.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
const title=f=>f.metadata?.title||f.filename;
const subject=f=>f.metadata?.index?.[0]||"Other Question Banks";
const count=files=>files.reduce((n,f)=>n+(Number(f.questionCount)||0),0);
export default function StudentHome(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[user,setUser]=useState(null),[dark,setDark]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[exam,setExam]=useState("all"),[search,setSearch]=useState(""),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;const owner=studentToken();if(!owner){navigate("/login",{replace:true});return;}setLoading(true);setError("");
 Promise.all([studyRequest("me",undefined,owner),studyRequest("settings",undefined,owner),fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000),cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("Could not load question bank");const d=await r.json();if(!Array.isArray(d.files))throw new Error("Invalid question bank response");return d.files;})]).then(([u,s,f])=>{if(active&&studentToken()===owner){setUser(u.user);setDark(!!s.settings.dark);setFiles(f);setSelected(old=>old.filter(id=>f.some(x=>x.filename===id)));}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[navigate,refresh]);
 const exams=[...new Set(files.flatMap(f=>Array.isArray(f.metadata?.exams)?f.metadata.exams:[]))];
 const available=files.filter(f=>exam==="all"||f.metadata?.exams?.includes(exam));
 const terms=search.toLowerCase().split(",").map(t=>t.trim()).filter(Boolean);
 const visible=available.filter(f=>!terms.length||terms.some(t=>[title(f),f.filename,...(Array.isArray(f.metadata?.index)?f.metadata.index:[])].join(" ").toLowerCase().includes(t)));
 const groups=new Map();for(const f of visible){const key=subject(f);groups.set(key,[...(groups.get(key)||[]),f]);}
 const chosen=available.filter(f=>selected.includes(f.filename));
 const toggle=id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 async function start(){if(!chosen.length||busy)return;setBusy(true);setError("");try{const owner=studentToken();if(!owner)throw new Error("Login required");const meta=await dataManager.getExamData("examMeta");if(meta&&(meta.studentAttemptId||meta.mock)&&!window.confirm("Start a new quiz? Current local quiz may be replaced. Cloud-saved attempts remain in Resume Quiz."))return;
 const saved=await dataManager.setExamData("quizData",chosen.map(f=>({name:f.filename,questionCount:f.questionCount,levelCounts:f.levelCounts,imageCount:f.imageCount,serverSource:true})));
 if(!saved||studentToken()!==owner)throw new Error("Could not prepare quiz");navigate("/sections?mode=student");
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 const theme=()=>{const next=!dark;setDark(next);studyRequest("settings",{dark:next}).catch(e=>setError(e.message));};
 return <main className={"sd vn-student-home "+(dark?"sd-dark":"")}><StudentHeader title="Vidya Neer" icon="cap" dark={dark} onTheme={theme}/><section>
 <div className="vn-home-hero"><div><small>YOUR STUDY SPACE</small><h2>{user?"Welcome, "+user.name:"Welcome to Vidya Neer"}</h2><p>Learn · Practice · Achieve</p></div><StudentIcon name="cap" size={44}/></div>
 <div className="sd-grid vn-home-actions"><Link className="sd-tool lavender" to="/dashboard"><StudentIcon name="grid"/><b>My Dashboard</b><small>Track your progress</small></Link><Link className="sd-tool orange" to="/revision"><StudentIcon name="calendar"/><b>Smart Revision</b><small>Revise due questions</small></Link><Link className="sd-tool green" to="/mock-test"><StudentIcon name="test"/><b>Mock Test</b><small>Timed exam practice</small></Link><Link className="sd-tool blue" to="/resume"><StudentIcon name="play"/><b>Resume Quiz</b><small>Continue saved tests</small></Link></div>
 <h3>Start a New Practice Quiz</h3><div className="vn-home-library"><label htmlFor="student-exam">Select Exam</label><select id="student-exam" value={exam} onChange={e=>{setExam(e.target.value);setSelected([]);}}><option value="all">All Exams</option>{exams.map(e=><option key={e}>{e}</option>)}</select><div className="sd-grid vn-three-stats vn-library-stats">{[[new Set(available.map(subject)).size,"Subjects","book"],[available.length,"Topics","grid"],[count(available),"MCQs","test"]].map(([n,l,i])=><div key={l} className="sd-tile lavender"><strong>{loading?"—":n.toLocaleString("en-IN")}</strong><StudentIcon name={i} size={18}/><span>{l}</span></div>)}</div>
 <div className="vn-home-search"><input aria-label="Search topics" placeholder="Search subjects or topics" value={search} onChange={e=>setSearch(e.target.value)}/><button aria-label="Refresh topics" onClick={()=>setRefresh(n=>n+1)} disabled={loading}><StudentIcon name="history"/></button></div>
 <h3>Browse Subjects</h3>{error&&<p className="sd-error" role="alert">{error}</p>}{loading?<p role="status">Loading question bank…</p>:!groups.size?<p>No topics found.</p>:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([name,rows])=><details key={name} className="vn-home-subject" open={search.trim()?true:undefined}><summary><StudentIcon name="book"/><b>{name}</b><small>{count(rows).toLocaleString("en-IN")} MCQs</small><StudentIcon name="arrow" size={16}/></summary>{rows.map(f=><label key={f.filename} className={"vn-home-topic "+(selected.includes(f.filename)?"selected":"")}><input type="checkbox" checked={selected.includes(f.filename)} onChange={()=>toggle(f.filename)}/><span><b>{title(f)}</b><small>{Array.isArray(f.metadata?.index)?f.metadata.index.slice(1).join(" · "):""}</small></span><small>{f.questionCount} MCQs</small></label>)}</details>)}
 <div className="vn-home-selected"><span>{chosen.length} topics selected</span><b>{count(chosen).toLocaleString("en-IN")} MCQs</b>{chosen.length>0&&<button onClick={()=>setSelected([])}>Clear</button>}</div><button className="sd-primary" disabled={!chosen.length||loading||busy} onClick={start}><StudentIcon name="play"/>{busy?"Preparing…":"Continue to Quiz Setup"}<StudentIcon name="arrow"/></button><p className="sd-muted">Account practice can save progress to your student profile. Local upload quizzes stay on this device.</p></div><Link className="vn-home-upload" to="/?mode=upload"><StudentIcon name="book"/> Upload your own quiz files <StudentIcon name="arrow"/></Link>
 </section></main>;
}
