import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import React,{useEffect,useRef,useState} from "react";
import {useNavigate} from "react-router-dom";
import {studentToken,sessionFingerprint,studyRequest} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import {shuffleAnswerOptions} from "../utils/shuffleAnswerOptions";
import "./StudentDashboard.css";
import "./StudentHome.css";
import "../styles/SectionSetupPage.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/+$/,"");
const round=n=>Number(n.toFixed(2));
const getFileQuestionCount=f=>Math.max(0,Math.trunc(Number(f.questionCount)||0));
const getFileLevelCounts=f=>Object.fromEntries([0,1,2].map(l=>[l,Math.max(0,Math.trunc(Number(f.levelCounts?.[l])||0))]));
const banksFor=(files,pattern)=>files.filter(f=>getFileQuestionCount(f)>0&&(pattern==="Custom"||f.metadata?.exams?.includes(pattern)));
const maxQuestions=files=>Math.min(500,files.reduce((n,f)=>n+getFileQuestionCount(f),0));
const selectedCount=(file,counts,ranges,modes)=>modes[file.filename]?(ranges[file.filename]?ranges[file.filename].endIndex-ranges[file.filename].startIndex+1:0):[0,1,2].reduce((n,l)=>n+(counts[file.filename]?.[l]||0),0);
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
function adjustSectionMinutes(previous,activeFiles,duration,filename,delta){
 if(!activeFiles.some(f=>f.filename===filename)||![1,-1].includes(delta))return previous;
 const current=previous[filename]||0,allocated=activeFiles.reduce((n,f)=>n+(previous[f.filename]||0),0);
 if(delta===1&&(allocated>=duration||current>=duration))return previous;
 if(delta===-1&&current<=1)return previous;
 return {...previous,[filename]:current+delta};
}
const dashboardGlyphs = {
  settings:<><path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></>,
  shuffle:<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c5 0 7-12 12-12h3m-4-4 4 4-4 4"/>,
  review:<><path d="M6 3h12v18l-6-4-6 4Z"/><path d="m9 10 2 2 4-4"/></>,
  timer:<><circle cx="12" cy="14" r="8"/><path d="M10 2h4M12 6V2m0 12 3-3m4-6 2 2"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  checked:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/></>,
  unchecked:<rect x="3" y="3" width="18" height="18" rx="3"/>,
  minus:<path d="M5 12h14"/>,

  cap: <><path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5M22 10v6"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></>,
  shield: <path d="M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Z"/>,
  calculator: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h1m6 0h1M8 15h1m6 0h1M8 18h1m6 0h1"/></>,
  circleCheck: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6"/></>,
  down: <path d="m6 9 6 6 6-6"/>,
};

function MockExamIcon({ name, className = "" }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{dashboardGlyphs[name]}</svg>;
}

function MockExamDropdown({exam,patterns,onSelect,disabled}){
 const [examDropdownOpen,setExamDropdownOpen]=useState(false);
 const examDropdownRef=useRef(null),examTriggerRef=useRef(null),examRadioRefs=useRef([]);
 const examChoices=patterns.map(name=>({value:name,label:name,icon:name==="Custom"?"layers":name==="JKSSB Constable"?"shield":name==="JKSSB FAA"?"calculator":"file"}));
 const selectExam=value=>{
  if(value!==exam)onSelect(value);
  setExamDropdownOpen(false);
  examTriggerRef.current?.focus({preventScroll:true});
 };
 useEffect(()=>{
  if(!examDropdownOpen)return;
  const outside=event=>{if(!examDropdownRef.current?.contains(event.target))setExamDropdownOpen(false);};
  document.addEventListener("pointerdown",outside);
  return()=>document.removeEventListener("pointerdown",outside);
 },[examDropdownOpen]);
 useEffect(()=>{if(disabled)setExamDropdownOpen(false);},[disabled]);
 const examDropdownKey=event=>{
  if(event.key==="Escape"&&examDropdownOpen){event.preventDefault();setExamDropdownOpen(false);examTriggerRef.current?.focus({preventScroll:true});}
 };
 return (<div className="vn-exam-dropdown" ref={examDropdownRef} onKeyDown={examDropdownKey} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExamDropdownOpen(false);
        }}>
          <button type="button" id="vn-mock-exam" ref={examTriggerRef} className="vn-exam-trigger" aria-expanded={examDropdownOpen} aria-controls="vn-mock-exam-choices" aria-labelledby="vn-mock-exam-label vn-mock-exam-value" disabled={disabled} onClick={() => setExamDropdownOpen(old => !old)}>
            <MockExamIcon name="cap" className="vn-exam-cap" />
            <span id="vn-mock-exam-value">{exam}</span>
            <MockExamIcon name="down" className="vn-exam-arrow" />
          </button>
          <div id="vn-mock-exam-choices" className={`vn-exam-dropdown-branch${examDropdownOpen ? " vn-exam-dropdown-open" : ""}`} inert={!examDropdownOpen} aria-hidden={!examDropdownOpen}>
            <div className="vn-exam-dropdown-clip">
              <div className="vn-exam-choice-list" role="group" aria-labelledby="vn-mock-exam-label">
                {examChoices.map(({ value, label, icon }, index) => (
                  <button type="button" key={value} ref={node => { examRadioRefs.current[index] = node; }} className={`vn-exam-choice${exam === value ? " vn-exam-choice-active" : ""}`} aria-pressed={exam === value} disabled={disabled} onClick={() => selectExam(value)} onKeyDown={event => {
                    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
                    event.preventDefault();
                    const next = event.key === "Home" ? 0 : event.key === "End" ? examChoices.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + examChoices.length) % examChoices.length;
                    examRadioRefs.current[next]?.focus();
                  }}>
                    <span className="vn-exam-choice-icon"><MockExamIcon name={icon} /></span>
                    <span className="vn-exam-choice-text">{label}</span>
                    <span className="vn-exam-choice-check">{exam === value && <MockExamIcon name="circleCheck" />}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>);
}

export default function MockTestSetup(){
 const navigate=useNavigate(),[files,setFiles]=useState([]),[questionCounts,setQuestionCounts]=useState({}),[questionRanges,setQuestionRanges]=useState({}),[sectionShuffleSettings,setSectionShuffleSettings]=useState({}),[selected,setSelected]=useState([]),[search,setSearch]=useState(""),[opened,setOpened]=useState(()=>new Set()),[target,setTarget]=useState(80),[step,setStep]=useState(1),[pattern,setPattern]=useState("JKSSB JA"),[duration,setDuration]=useState(60),[marks,setMarks]=useState(1),[penalty,setPenalty]=useState(.25),[shuffle,setShuffle]=useState(true),[review,setReview]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false),[sectional,setSectional]=useState(false),[minutes,setMinutes]=useState({}),[dark,setDark]=useState(false),[editing,setEditing]=useState(null),[draft,setDraft]=useState(""),[loaded,setLoaded]=useState(false);
 useEffect(()=>{if(!studentToken()){navigate("/login",{replace:true});return;}let active=true;studyRequest("settings").then(s=>{if(active)setDark(!!s.settings.dark);}).catch(()=>{});fetch(base+"/api/question-bank",{signal:AbortSignal.timeout(20000)}).then(async r=>{if(!r.ok)throw new Error("Question bank unavailable");return r.json();}).then(d=>{if(active){const next=d.files||[];const first=next.some(f=>f.metadata?.exams?.includes("JKSSB JA"))?"JKSSB JA":"Custom";setFiles(next);setPattern(first);setTarget(Math.min(80,maxQuestions(banksFor(next,first))));setLoaded(true);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[navigate]);
 const available=banksFor(files,pattern),total=target,limit=maxQuestions(available),totalMarks=round(total*marks);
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
 const toggle=id=>{
 if(busy)return;
 if(selected.includes(id)){
  setSelected(old=>old.filter(x=>x!==id));
  setQuestionCounts(old=>Object.fromEntries(Object.entries(old).filter(([key])=>key!==id)));
  setQuestionRanges(old=>Object.fromEntries(Object.entries(old).filter(([key])=>key!==id)));
  setSectionShuffleSettings(old=>Object.fromEntries(Object.entries(old).filter(([key])=>key!==id)));
  setMinutes(old=>Object.fromEntries(Object.entries(old).filter(([key])=>key!==id)));
 }else setSelected(old=>[...old,id]);
};

 const quizData=chosen.map(f=>({...f,name:f.filename}));
 const countFor=f=>selectedCount(f,questionCounts,questionRanges,sectionShuffleSettings);
 const selectedTotal=chosen.reduce((n,f)=>n+countFor(f),0);
 const activeFiles=chosen.filter(f=>countFor(f)>0);
 const allocated=activeFiles.reduce((n,f)=>n+(minutes[f.filename]||0),0);
 const configValid=loaded&&Number.isInteger(total)&&total>=1&&total<=limit&&Number.isInteger(duration)&&duration>=1&&duration<=300&&totalMarks>=.5&&totalMarks<=2000&&Number.isFinite(penalty)&&penalty>=0&&penalty<=10;
 const valid=configValid&&selectedTotal===total&&chosen.length>0&&(!sectional||(allocated===duration&&activeFiles.every(f=>Number.isInteger(minutes[f.filename])&&minutes[f.filename]>0)));
 const handleInputChange=(name,level,value)=>{
  const file=chosen.find(f=>f.filename===name);if(!file||busy)return;
  const max=getFileLevelCounts(file)[level];const n=Math.max(0,Math.min(max,Math.trunc(Number(value)||0)));
  setQuestionCounts(old=>({...old,[name]:{...old[name],[level]:n}}));
 };
 const handleRangeChange=(name,type,value)=>{
  const f=chosen.find(f=>f.filename===name);if(!f||busy)return;
  const max=getFileQuestionCount(f);
  setQuestionRanges(old=>{const r=old[name]||{startIndex:1,endIndex:max};
   const n=Math.trunc(Number(value)||1);
   return {...old,[name]:type==="start"?{...r,startIndex:Math.max(1,Math.min(n,r.endIndex))}:{...r,endIndex:Math.max(r.startIndex,Math.min(n,max))}};
  });
 };
 const handleSectionShuffleToggle=(name,noShuffle)=>{
  const f=chosen.find(f=>f.filename===name);if(!f||busy)return;
  if(noShuffle)setQuestionRanges(old=>({...old,[name]:old[name]||{startIndex:1,endIndex:getFileQuestionCount(f)}}));
  setSectionShuffleSettings(old=>({...old,[name]:noShuffle}));
 };
 async function start(){
  if(step!==3||!valid||busy)return;
  if(!window.confirm("Start timed mock test? The current local quiz will be replaced."))return;
  setBusy(true);setError("");
  try{
   const owner=studentToken(),fingerprint=await sessionFingerprint(owner);
   const selections=activeFiles.map(f=>{
    if(sectionShuffleSettings[f.filename]){const {startIndex,endIndex}=questionRanges[f.filename];return {filename:f.filename,mode:"range",startIndex,endIndex};}
    return {filename:f.filename,mode:"difficulty",counts:Object.fromEntries([0,1,2].map(l=>[l,questionCounts[f.filename]?.[l]||0]))};
   });
   const response=await fetch(base+"/api/question-bank/select",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({files:selections}),signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw new Error("Could not select mock questions");
   const result=await response.json();
   if(result.questions?.length!==target)throw new Error("Question count changed; reload and try again");
   if(!fingerprint||studentToken()!==owner)throw new Error("Session changed");
   const questions=shuffle?shuffleAnswerOptions(result.questions):result.questions;
   const sections=sectional?activeFiles.map(f=>({count:countFor(f),minutes:minutes[f.filename]})):null;
   // Match section boundaries to selected banks, rather than relying on response order.
   const ordered=activeFiles.flatMap(f=>questions.filter(q=>q.section===f.filename));
   if(sectional&&(ordered.length!==total||activeFiles.some(f=>ordered.filter(q=>q.section===f.filename).length!==countFor(f))))throw new Error("Section order could not be verified");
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
 const openEdit=i=>{if(document.activeElement instanceof HTMLInputElement)document.activeElement.blur();setDraft(String(cards[i].value));setEditing(i);};
 const changePattern=p=>{setPattern(p);setTarget(Math.min(total||80,maxQuestions(banksFor(files,p))));setSelected([]);setOpened(new Set());setSearch("");setQuestionCounts({});setQuestionRanges({});setSectionShuffleSettings({});setMinutes({});setEditing(null);};
 const saveEdit=()=>{
  if(!canSave)return;
  if(editing===0){setTarget(draftValue);setMinutes({});}
  if(editing===1)setDuration(draftValue);
  if(editing===2)setMarks(draftValue/total);
  if(editing===3)setPenalty(draftValue);
  setEditing(null);
 };
 const shiftDraft=delta=>setDraft(String(round(Math.min(selectedCard.max,Math.max(selectedCard.min,(Number.isFinite(draftValue)?draftValue:selectedCard.min)+delta*selectedCard.step)))));
 const numberChoice=(label,options,value,setter)=><div className="vn-field"><b>{label}</b><div className="vn-choice-row">{options.map(x=><button type="button" key={x} aria-pressed={value===x} onClick={()=>setter(x)}>{x===0?"None":x}</button>)}</div></div>;
 return <main className={"sd vn-mock "+(dark?"sd-dark":"")}><StudentHeader title="Mock Test" icon="test" dark={dark} onTheme={()=>setDark(v=>!v)}/><section>
 <div className="vn-stepper">{["Exam","Subjects","Finish"].map((label,i)=><div key={label} className={step>=i+1?"active":""}><span>{i+1}</span><small>{label}</small></div>)}</div>
 {error&&<p className="sd-error" role="alert">{error}</p>}
 <div className="vn-mock-panel">
 {step===1?<><h2 id="vn-mock-exam-label">Select Exam</h2><MockExamDropdown exam={pattern} patterns={patterns} onSelect={changePattern} disabled={!loaded||busy}/>{!loaded&&<p className="sd-muted">Loading exam choices…</p>}{loaded&&!limit&&<p className="sd-muted">No categorized questions available for this exam.</p>}</>:step===2?<><h2>Subjects</h2><div className="vn-home-library vn-mock-subjects"><div className="vn-home-search"><input aria-label="Search topics" placeholder="Search subjects or topics" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <div className="vn-home-browse"><h3>Browse Subjects</h3><button type="button" className="vn-home-expand" disabled={!keys.length||isSearching} aria-label={allOpen?"Collapse All":"Expand All"} title={allOpen?"Collapse All":"Expand All"} onClick={()=>setOpened(allOpen?new Set():new Set(keys))}><StudentIcon name={allOpen?"collapse":"expand"} size={18}/></button></div>{!visible.length?<p>No topics found.</p>:<div className="vn-home-tree">{renderTree(tree)}</div>}
 <div className="vn-home-selected"><span>{chosen.length} topics selected</span><b>{count(chosen).toLocaleString("en-IN")} MCQs</b>{chosen.length>0&&<button onClick={()=>{setSelected([]);setQuestionCounts({});setQuestionRanges({});setSectionShuffleSettings({});setMinutes({});}}>Clear All</button>}</div>{chosen.length>0&&<div className="vn-home-chips" aria-label="Selected topics">{chosen.map(f=><div key={f.filename}><StudentIcon name="file" size={17}/><span>{title(f)} ({f.questionCount})</span><button type="button" aria-label={"Remove "+title(f)} onClick={()=>toggle(f.filename)}><StudentIcon name="close" size={15}/></button></div>)}</div>}<p className="sd-muted">Choose topics manually. Required: {target} questions. Selected banks contain {count(chosen).toLocaleString("en-IN")} MCQs.</p>{chosen.length>0&&maxQuestions(chosen)<target&&<p className="sd-error">Select more topics to reach the required question count.</p>}</div></>:<><h2>Finish</h2><div className="vn-mock-selection-total" role="status"><strong>{selectedTotal} / {target}</strong><span>Questions selected</span><small>{selectedTotal===target?"Required question count matched":selectedTotal<target?(target-selectedTotal)+" more questions required":(selectedTotal-target)+" extra questions — reduce selection"}</small></div><fieldset className="vn-mock-finish-fieldset" disabled={busy}><div className={"section-page vn-mock-finish "+(dark?"dark-mode":"")}><div className="sections-grid">
          {quizData.map(file => {
            const levelCounts = getFileLevelCounts(file);
            const totalQuestions = getFileQuestionCount(file);

            const fileSelected = sectionShuffleSettings[file.name] 
              ? (questionRanges[file.name] ? questionRanges[file.name].endIndex - questionRanges[file.name].startIndex + 1 : 0)
              : Object.values(questionCounts[file.name] || {}).reduce((a, b) => a + b, 0);
            const imageCount = file.imageCount || 0;

            return (
              <div key={file.name} className="section-card">
                <div className="section-card-header">
                  <div className="section-name-row">
                    <h3 className="section-name"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6"/></svg><span>{title(file)}</span></h3>
                    {imageCount > 0 && <span className="preview-images-btn">🖼️ {imageCount}</span>}
                  </div>

                  <div className="section-controls-row">
                    <div className="section-stats">
                      <span className="total-questions">{totalQuestions} Total</span>
                      <span className="selected-count">{fileSelected} Selected</span>
                    </div>

                    <div className="section-shuffle-toggle">
                      <label className="shuffle-checkbox">
                        <input
                          type="checkbox"
                          checked={sectionShuffleSettings[file.name] || false}
                          onChange={(e) => handleSectionShuffleToggle(file.name, e.target.checked)}
                        />
                        <span className="checkbox-custom"></span>
                        <span className="shuffle-label">No Shuffle</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="difficulty-controls">
                  {!sectionShuffleSettings[file.name] ? (
                    // Original difficulty-based selection
                    [0, 1, 2].map(level => {
                      const labels = ['Easy', 'Medium', 'Hard'];
                      const icons = [<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>, <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m13 2-9 12h7l-1 8 10-12h-7z"/></svg>, <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3c1 5 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 4-7 0 3 1 4 2 4 2-3 1-6 0-9Z"/></svg>];
                      const maxAvailable = levelCounts[level];
                      const currentValue = questionCounts[file.name]?.[level] || 0;

                      return (
                        <div className={`difficulty-group difficulty-level-${level}`} key={level}>
                          <div className="difficulty-header">
                            <span className="difficulty-icon">{icons[level]}</span>
                            <div className="difficulty-info">
                              <span className="difficulty-name">{labels[level]}</span>
                            </div>
                            <span className="difficulty-counter">{currentValue || 0}/{maxAvailable}</span>
                          </div>

                          <div className="slider-container">
                            <button 
                              className="control-button"
                              onClick={() => handleInputChange(file.name, level, Math.max(0, currentValue - 1))}
                              disabled={currentValue <= 0}
                              title="Decrease"
                            >
                              −
                            </button>
                            <input
                              type="range"
                              min="0"
                              max={maxAvailable}
                              value={currentValue || 0}
                              onChange={(e) => handleInputChange(file.name, level, e.target.value)}
                              className="question-slider"
                            />
                            <button 
                              className="control-button"
                              onClick={() => handleInputChange(file.name, level, Math.min(maxAvailable, currentValue + 1))}
                              disabled={currentValue >= maxAvailable}
                              title="Increase"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    // Range-based selection for this section's no-shuffle mode
                    <div className="range-selection">
                      <div className="range-header">
                        <span className="range-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M3 5h2v3M3 11h2l-2 3h2M3 17h2v3H3"/></svg></span>
                        <div className="range-info">
                          <span className="range-name">Question Range</span>
                          <span className="range-counter">
                            Q{questionRanges[file.name]?.startIndex || 1} - Q{questionRanges[file.name]?.endIndex || totalQuestions}
                            ({(questionRanges[file.name]?.endIndex || totalQuestions) - (questionRanges[file.name]?.startIndex || 1) + 1} questions)
                          </span>
                        </div>
                      </div>

                      <div className="range-controls">
                        <div className="range-group">
                          <label className="range-label">Start Question:</label>
                          <div className="slider-container">
                            <button 
                              className="control-button"
                              onClick={() => handleRangeChange(file.name, 'start', (questionRanges[file.name]?.startIndex || 1) - 1)}
                              disabled={(questionRanges[file.name]?.startIndex || 1) <= 1}
                              title="Decrease Start"
                            >
                              −
                            </button>
                            <input
                              type="range"
                              min="1"
                              max={questionRanges[file.name]?.endIndex || totalQuestions}
                              value={questionRanges[file.name]?.startIndex || 1}
                              onChange={(e) => handleRangeChange(file.name, 'start', e.target.value)}
                              className="question-slider"
                            />
                            <button 
                              className="control-button"
                              onClick={() => handleRangeChange(file.name, 'start', (questionRanges[file.name]?.startIndex || 1) + 1)}
                              disabled={(questionRanges[file.name]?.startIndex || 1) >= (questionRanges[file.name]?.endIndex || totalQuestions)}
                              title="Increase Start"
                            >
                              +
                            </button>
                          </div>
                          <span className="range-value">Q{questionRanges[file.name]?.startIndex || 1}</span>
                        </div>

                        <div className="range-group">
                          <label className="range-label">End Question:</label>
                          <div className="slider-container">
                            <button 
                              className="control-button"
                              onClick={() => handleRangeChange(file.name, 'end', (questionRanges[file.name]?.endIndex || totalQuestions) - 1)}
                              disabled={(questionRanges[file.name]?.endIndex || totalQuestions) <= (questionRanges[file.name]?.startIndex || 1)}
                              title="Decrease End"
                            >
                              −
                            </button>
                            <input
                              type="range"
                              min={questionRanges[file.name]?.startIndex || 1}
                              max={totalQuestions}
                              value={questionRanges[file.name]?.endIndex || totalQuestions}
                              onChange={(e) => handleRangeChange(file.name, 'end', e.target.value)}
                              className="question-slider"
                            />
                            <button 
                              className="control-button"
                              onClick={() => handleRangeChange(file.name, 'end', (questionRanges[file.name]?.endIndex || totalQuestions) + 1)}
                              disabled={(questionRanges[file.name]?.endIndex || totalQuestions) >= totalQuestions}
                              title="Increase End"
                            >
                              +
                            </button>
                          </div>
                          <span className="range-value">Q{questionRanges[file.name]?.endIndex || totalQuestions}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div></div><div className="vn-mock-config">
 <div className="vn-mock-config-heading"><MockExamIcon name="settings"/><h3>Configuration</h3></div>
 <div className="vn-mock-config-grid" role="group" aria-label="Mock configuration">
 {[
  {label:"Shuffle Options",icon:"shuffle",tone:"lavender",checked:shuffle,set:setShuffle},
  {label:"Mark for Review",icon:"review",tone:"blue",checked:review,set:setReview},
  {label:"Sectional Timer",icon:"timer",tone:"orange",checked:sectional,set:setSectional}
 ].map(item=><button key={item.label} type="button" className={"vn-mock-config-card "+item.tone} aria-pressed={item.checked} onClick={()=>item.set(v=>!v)}>
  <span className="vn-mock-config-card-top"><MockExamIcon name={item.icon}/><MockExamIcon name={item.checked?"checked":"unchecked"}/></span>
  <span className="vn-mock-config-label">{item.label}</span><small>{item.checked?"Enabled":"Disabled"}</small>
 </button>)}
 <div className="vn-mock-config-card green vn-mock-config-fixed" role="group" aria-label="Auto Submit, always enabled">
  <span className="vn-mock-config-card-top"><StudentIcon name="test" size={24}/><StudentIcon name="lock" size={20}/></span>
  <span className="vn-mock-config-label">Auto Submit</span><small>Always enabled</small>
 </div>
 </div>
</div>
{sectional&&<div className="vn-mock-timer-panel">
 <div className="vn-mock-config-heading"><MockExamIcon name="clock"/><h3>Sectional Timer</h3></div>
 <div className="vn-mock-timer-total"><span>Total Exam Time</span><strong>{duration} Minutes</strong></div>
 <div className="vn-mock-timer-list">
 {!activeFiles.length&&<p className="sd-muted">Select questions to allocate section time.</p>}
 {activeFiles.map(f=><div className="vn-mock-timer-card" key={f.filename}>
  <div className="vn-mock-timer-name"><StudentIcon name="book"/><strong>{title(f)}</strong></div>
  <div className="vn-mock-timer-controls"><span>Duration</span>
   <div className="vn-mock-time-stepper" role="group" aria-label={"Duration for "+title(f)}>
    <button type="button" aria-label={"Decrease "+title(f)+" duration by 1 minute"} disabled={(minutes[f.filename]||0)<=1||busy} onClick={()=>setMinutes(old=>adjustSectionMinutes(old,activeFiles,duration,f.filename,-1))}><MockExamIcon name="minus"/></button>
    <div className="vn-mock-minute-value" aria-label={(minutes[f.filename]||0)+" minutes"}><strong>{minutes[f.filename]||0}</strong><small>min</small></div>
    <button type="button" aria-label={"Increase "+title(f)+" duration by 1 minute"} disabled={allocated>=duration||busy||(minutes[f.filename]||0)>=duration} onClick={()=>setMinutes(old=>adjustSectionMinutes(old,activeFiles,duration,f.filename,1))}><StudentIcon name="plus" size={18}/></button>
   </div>
  </div>
 </div>)}
 </div>
 <div className={"vn-mock-timer-summary "+(allocated===duration&&activeFiles.length>0&&activeFiles.every(f=>(minutes[f.filename]||0)>0)?"complete":"pending")} role="status">
  <div className="vn-mock-timer-total"><strong>Allocated Time</strong><strong>{allocated}/{duration} min</strong></div>
  <progress className="vn-mock-timer-progress" value={Math.min(allocated,duration)} max={duration} aria-label="Allocated exam time"/>
  <div className="vn-mock-timer-status"><MockExamIcon name={allocated===duration&&activeFiles.length>0&&activeFiles.every(f=>(minutes[f.filename]||0)>0)?"circleCheck":"clock"}/><span>{allocated>duration?(allocated-duration)+" extra minutes — reduce allocation":allocated<duration?(duration-allocated)+" minutes remaining":activeFiles.some(f=>!(minutes[f.filename]>0))?"Allocate at least 1 minute to every section":"Time allocation completed"}</span></div>
  {activeFiles.length>duration&&<p className="sd-error">Exam time is too short to allocate at least 1 minute to each active section.</p>}
  {allocated===duration&&activeFiles.some(f=>!(minutes[f.filename]>0))&&<p className="sd-muted">Reduce another section’s time to free minutes for unallocated sections.</p>}
 </div>
</div>}</fieldset></>}
 </div>{step===1&&<><div className="sd-grid sd-stats vn-mock-stats">{cards.map((card,i)=><button type="button" key={card.label} className={"sd-tile vn-mock-edit-card "+card.color} aria-label={"Edit "+card.label+": "+card.value} aria-expanded={editing===i} disabled={busy||!loaded||(i===0&&!limit)||(i===2&&!total)} onClick={()=>openEdit(i)}><small className="vn-mock-pencil" aria-hidden="true">✎</small><strong>{card.value}</strong><StudentIcon name={card.icon}/><span>{card.label}</span></button>)}</div>
 {selectedCard&&<div className="vn-mock-panel vn-mock-editor" role="group" aria-labelledby="vn-edit-label"><div className="vn-mock-edit-head"><h2 id="vn-edit-label">Edit {selectedCard.label}</h2><button type="button" aria-label="Close editor" onClick={()=>setEditing(null)}>×</button></div><div className="vn-counter"><button type="button" aria-label="Decrease value" onClick={()=>shiftDraft(-1)}>−</button><input aria-label={selectedCard.label} type="number" min={selectedCard.min} max={selectedCard.max} step={selectedCard.integer?1:.01} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")saveEdit();if(e.key==="Escape")setEditing(null);}}/><button type="button" aria-label="Increase value" onClick={()=>shiftDraft(1)}>+</button></div>{editing===3&&numberChoice("Quick values",[0,.25,.5,1],draftValue,v=>setDraft(String(v)))}<p className="sd-muted">{editing===0?"Set the required number of questions. Choose subjects and exact counts manually in the next steps.":editing===2?"Marks per correct answer = total marks ÷ questions.":editing===3?"Deduction per incorrect answer.":"Total exam duration in minutes."}</p><small>Allowed: {selectedCard.min}–{selectedCard.max}</small>{!canSave&&<p className="sd-error" role="status">Enter a valid value within the allowed range and scoring limits.</p>}<div className="vn-step-actions"><button type="button" onClick={()=>setEditing(null)}>Cancel</button><button type="button" className="sd-primary" disabled={!canSave} onClick={saveEdit}>Save</button></div></div>}
 {total>0&&(totalMarks<.5||totalMarks>2000)&&<p className="sd-error">Total marks must be between 0.5 and 2000.</p>}</>}
 {step===3&&<p className="sd-muted">Skipped answers score zero. Only answers received before the server deadline count in cloud marks.</p>}
 <div className="vn-step-actions">{step>1&&<button disabled={busy} onClick={()=>{setEditing(null);setStep(s=>s-1);window.scrollTo(0,0);}}>Back</button>}{step<3?<button className="sd-primary" onClick={()=>{setStep(s=>s+1);window.scrollTo(0,0);}} disabled={busy||!configValid||editing!==null||(step===2&&(!chosen.length||maxQuestions(chosen)<target))}>Next <StudentIcon name="arrow"/></button>:<button className="sd-primary" disabled={!valid||busy||editing!==null} onClick={start}><StudentIcon name="play"/>{busy?"Starting…":"Start Mock"}</button>}</div></section></main>;
}
