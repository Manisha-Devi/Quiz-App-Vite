import React,{useEffect,useRef,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {studentToken,studyRequest} from "../services/studentStudyApi";
import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import dataManager from "../utils/dataManager";
import "./StudentDashboard.css";
import "./StudentHome.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
const title=f=>f.metadata?.title||f.filename;
const indexOf=f=>{
 const parts=Array.isArray(f.metadata?.index)?f.metadata.index.filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim()):[];
 return parts.length?parts:["Other Question Banks"];
};
const subject=f=>indexOf(f)[0];
const makeNode=()=>({children:new Map(),files:[],total:0});
const buildTree=files=>{
 const root=makeNode();
 for(const f of files){let node=root;const total=Number(f.questionCount)||0;node.total+=total;
  for(const name of indexOf(f)){if(!node.children.has(name))node.children.set(name,makeNode());node=node.children.get(name);node.total+=total;}
  node.files.push(f);
 }
 return root;
};
const folderKeys=(node,prefix=[])=>[...node.children].flatMap(([name,child])=>{const parts=[...prefix,name];return [JSON.stringify(parts),...folderKeys(child,parts)];});
const sortFolders=([a],[b])=>a==="Other Question Banks"?1:b==="Other Question Banks"?-1:a.localeCompare(b);
const count=files=>files.reduce((n,f)=>n+(Number(f.questionCount)||0),0);
const dashboardGlyphs = {
  cap: <><path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5M22 10v6"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></>,
  shield: <path d="M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Z"/>,
  calculator: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h1m6 0h1M8 15h1m6 0h1M8 18h1m6 0h1"/></>,
  circleCheck: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6"/></>,
  down: <path d="m6 9 6 6 6-6"/>,
};

function DashboardIcon({ name, className = "" }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{dashboardGlyphs[name]}</svg>;
}


export default function StudentHome(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[user,setUser]=useState(null),[dark,setDark]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[exam,setExam]=useState("JKSSB JA"),[search,setSearch]=useState(""),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[opened,setOpened]=useState(()=>new Set());
 useEffect(()=>{let active=true;const owner=studentToken();if(!owner){navigate("/login",{replace:true});return;}setLoading(true);setError("");
 Promise.all([studyRequest("me",undefined,owner),studyRequest("settings",undefined,owner),fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000),cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("Could not load question bank");const d=await r.json();if(!Array.isArray(d.files))throw new Error("Invalid question bank response");return d.files;})]).then(([u,s,f])=>{if(active&&studentToken()===owner){setUser(u.user);setDark(!!s.settings.dark);setFiles(f);setSelected(old=>old.filter(id=>f.some(x=>x.filename===id)));}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[navigate,refresh]);
 const [examDropdownOpen,setExamDropdownOpen]=useState(false);
 const examDropdownRef=useRef(null),examTriggerRef=useRef(null),examRadioRefs=useRef([]);
  const examOptions = [...new Set(["JKSSB JA", "JKSSB Constable", "JKSSB FAA", ...files.flatMap(f => Array.isArray(f.metadata?.exams) ? f.metadata.exams : [])])];
  const examChoices = [{ value: "all", label: "All Exams", icon: "layers" },
    ...examOptions.map(name => ({ value: name, label: name, icon: name === "JKSSB Constable" ? "shield" : name === "JKSSB FAA" ? "calculator" : "file" }))];
  const selectExam = value => {
    if (value !== exam) {
      setExam(value);
      setSelected([]);
      setOpened(new Set());
    }
    setExamDropdownOpen(false);
    examTriggerRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!examDropdownOpen) return;
    const outside = event => {
      if (!examDropdownRef.current?.contains(event.target)) setExamDropdownOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [examDropdownOpen]);
  const examDropdownKey = event => {
    if (event.key === "Escape" && examDropdownOpen) {
      event.preventDefault();
      setExamDropdownOpen(false);
      examTriggerRef.current?.focus({ preventScroll: true });
    }
  };

 const available=files.filter(f=>exam==="all"||f.metadata?.exams?.includes(exam));
 const terms=search.toLowerCase().split(",").map(t=>t.trim()).filter(Boolean);
 const visible=available.filter(f=>!terms.length||terms.some(t=>[title(f),f.filename,...indexOf(f)].join(" ").toLowerCase().includes(t)));
 const tree=buildTree(visible),keys=folderKeys(tree),isSearching=terms.length>0;
 const allOpen=keys.length>0&&keys.every(k=>opened.has(k));
 const renderTree=(node,prefix=[]) => <>
  {[...node.children].sort(sortFolders).map(([name,child])=>{
   const parts=[...prefix,name],key=JSON.stringify(parts),expanded=isSearching||opened.has(key);
   return <div className={"vn-home-subject "+(expanded?"expanded":"")} key={key}>
    <button type="button" className="vn-home-folder-button" aria-expanded={expanded} onClick={()=>setOpened(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;})}><StudentIcon name={expanded?"folderOpen":"folder"} size={23}/><b>{name}</b><small className="vn-home-folder-count" title="Total MCQs">{child.total.toLocaleString("en-IN")}</small><StudentIcon name="arrow" size={17}/></button>
    <div className={"vn-home-branch "+(expanded?"open":"")} inert={!expanded} aria-hidden={!expanded}><div className="vn-home-clip"><div className="vn-home-children">{renderTree(child,parts)}</div></div></div>
   </div>;
  })}
  {[...node.files].sort((a,b)=>title(a).localeCompare(title(b))).map(f=><label key={f.filename} className={"vn-home-topic "+(selected.includes(f.filename)?"selected":"")}><StudentIcon name="file" size={19}/><span><b>{title(f)}</b>{f.imageCount>0&&<small>{f.imageCount} images</small>}</span><small className="vn-home-file-count" title="Total MCQs">{f.questionCount}</small><input type="checkbox" aria-label={"Select "+title(f)} checked={selected.includes(f.filename)} onChange={()=>toggle(f.filename)}/></label>)}
 </>;
 const chosen=available.filter(f=>selected.includes(f.filename));
 const toggle=id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 async function start(){if(!chosen.length||busy)return;setBusy(true);setError("");try{const owner=studentToken();if(!owner)throw new Error("Login required");const meta=await dataManager.getExamData("examMeta");if(meta&&(meta.studentAttemptId||meta.mock)&&!window.confirm("Start a new quiz? Current local quiz may be replaced. Cloud-saved attempts remain in Resume Quiz."))return;
 const saved=await dataManager.setExamData("quizData",chosen.map(f=>({name:f.filename,questionCount:f.questionCount,levelCounts:f.levelCounts,imageCount:f.imageCount,serverSource:true})));
 if(!saved||studentToken()!==owner)throw new Error("Could not prepare quiz");navigate("/sections?mode=student");
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 const theme=()=>{const next=!dark;setDark(next);studyRequest("settings",{dark:next}).catch(e=>setError(e.message));};
 return <main className={"sd vn-student-home "+(dark?"sd-dark":"")}><StudentHeader title="Vidya Neer" icon="cap" dark={dark} onTheme={theme}/><section>
 <div className="vn-home-hero"><div><small>YOUR STUDY SPACE</small><h2>{user?"Welcome, "+user.name:"Welcome to Vidya Neer"}</h2><p>Learn · Practice · Achieve</p></div><StudentIcon name="cap" size={44}/></div>
 <div className="sd-grid vn-home-actions"><Link className="sd-tool green" to="/mock-test"><StudentIcon name="test"/><b>Mock Test</b><small>Timed exam practice</small></Link><Link className="sd-tool blue" to="/resume"><StudentIcon name="play"/><b>Resume Quiz</b><small>Continue saved tests</small></Link></div>
 <h3>Start a New Practice Quiz</h3><div className="vn-home-library">        <label className="vn-exam-label" id="vn-exam-label" htmlFor="vn-exam">Select Exam</label>
        <div className="vn-exam-dropdown" ref={examDropdownRef} onKeyDown={examDropdownKey} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExamDropdownOpen(false);
        }}>
          <button type="button" id="vn-exam" ref={examTriggerRef} className="vn-exam-trigger" aria-expanded={examDropdownOpen} aria-controls="vn-exam-choices" aria-labelledby="vn-exam-label vn-exam-value" onClick={() => setExamDropdownOpen(old => !old)}>
            <DashboardIcon name="cap" className="vn-exam-cap" />
            <span id="vn-exam-value">{exam === "all" ? "All Exams" : exam}</span>
            <DashboardIcon name="down" className="vn-exam-arrow" />
          </button>
          <div id="vn-exam-choices" className={`vn-exam-dropdown-branch${examDropdownOpen ? " vn-exam-dropdown-open" : ""}`} inert={!examDropdownOpen} aria-hidden={!examDropdownOpen}>
            <div className="vn-exam-dropdown-clip">
              <div className="vn-exam-choice-list" role="group" aria-labelledby="vn-exam-label">
                {examChoices.map(({ value, label, icon }, index) => (
                  <button type="button" key={value} ref={node => { examRadioRefs.current[index] = node; }} className={`vn-exam-choice${exam === value ? " vn-exam-choice-active" : ""}`} aria-pressed={exam === value} onClick={() => selectExam(value)} onKeyDown={event => {
                    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
                    event.preventDefault();
                    const next = event.key === "Home" ? 0 : event.key === "End" ? examChoices.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + examChoices.length) % examChoices.length;
                    examRadioRefs.current[next]?.focus();
                  }}>
                    <span className="vn-exam-choice-icon"><DashboardIcon name={icon} /></span>
                    <span className="vn-exam-choice-text">{label}</span>
                    <span className="vn-exam-choice-check">{exam === value && <DashboardIcon name="circleCheck" />}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div><div className="sd-grid vn-three-stats vn-library-stats">{[[new Set(available.map(subject)).size,"Subjects","book"],[available.length,"Topics","grid"],[count(available),"MCQs","test"]].map(([n,l,i])=><div key={l} className="sd-tile lavender"><strong>{loading?"—":n.toLocaleString("en-IN")}</strong><StudentIcon name={i} size={18}/><span>{l}</span></div>)}</div>
 <div className="vn-home-search"><input aria-label="Search topics" placeholder="Search subjects or topics" value={search} onChange={e=>setSearch(e.target.value)}/><button aria-label="Refresh topics" onClick={()=>setRefresh(n=>n+1)} disabled={loading}><StudentIcon name="history"/></button></div>
 <div className="vn-home-browse"><h3>Browse Subjects</h3><button type="button" className="vn-home-expand" disabled={!keys.length||isSearching} aria-label={allOpen?"Collapse All":"Expand All"} title={allOpen?"Collapse All":"Expand All"} onClick={()=>setOpened(allOpen?new Set():new Set(keys))}><StudentIcon name={allOpen?"collapse":"expand"} size={18}/></button></div>{error&&<p className="sd-error" role="alert">{error}</p>}{loading?<p role="status">Loading question bank…</p>:!visible.length?<p>No topics found.</p>:<div className="vn-home-tree">{renderTree(tree)}</div>}
 <div className="vn-home-selected"><span>{chosen.length} topics selected</span><b>{count(chosen).toLocaleString("en-IN")} MCQs</b>{chosen.length>0&&<button onClick={()=>setSelected([])}>Clear All</button>}</div>{chosen.length>0&&<div className="vn-home-chips" aria-label="Selected topics">{chosen.map(f=><div key={f.filename}><StudentIcon name="file" size={17}/><span>{title(f)} ({f.questionCount})</span><button type="button" aria-label={"Remove "+title(f)} onClick={()=>toggle(f.filename)}><StudentIcon name="close" size={15}/></button></div>)}</div>}<button className="sd-primary" disabled={!chosen.length||loading||busy} onClick={start}><StudentIcon name="play"/>{busy?"Preparing…":"Continue to Quiz Setup"}<StudentIcon name="arrow"/></button><p className="sd-muted">Account practice can save progress to your student profile. Local upload quizzes stay on this device.</p></div><Link className="vn-home-upload" to="/?mode=upload"><StudentIcon name="book"/> Upload your own quiz files <StudentIcon name="arrow"/></Link>
 </section></main>;
}
