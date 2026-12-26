import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import useOfflineStorage from "../hooks/useOfflineStorage";
import dataManager from "../utils/dataManager";
import dashboardCss from "../styles/ServerDataPage.css?inline";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "https://vidyaneer.onvoroa.com").replace(/\/+$/, "");

const dashboardGlyphs = {
  cap: <><path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5M22 10v6"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></>,
  shield: <path d="M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Z"/>,
  calculator: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h1m6 0h1M8 15h1m6 0h1M8 18h1m6 0h1"/></>,
  circleCheck: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>,
  folderOpen: <><path d="M3 19V7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1"/><path d="M3 19l3-8h16l-3 8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></>,
  book: <path d="M12 7C9 4 5 4 2 5v15c4-1 7-1 10 2 3-3 6-3 10-2V5c-3-1-7-1-10 2Zm0 0v15"/>,
  clipboard: <><rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6M9 19h4"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6"/></>,
  notebookTabs: <><rect x="4" y="2" width="15" height="20" rx="2"/><path d="M2 6h4M2 10h4M2 14h4M2 18h4M19 6h3v4h-3M19 14h3v4h-3M9 7h6M9 11h6"/></>,
  right: <path d="m9 6 6 6-6 6"/>,
  arrowRight: <path d="M5 12h14m-6-6 6 6-6 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  expand: <path d="m7 9 5-5 5 5M7 15l5 5 5-5"/>,
  collapse: <path d="m7 4 5 5 5-5M7 20l5-5 5 5"/>,
};

function DashboardIcon({ name, className = "" }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{dashboardGlyphs[name]}</svg>;
}

function ServerDataPage() {
  const [files, setFiles] = useState([]);
  const [selectedNames, setSelectedNames] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [exam, setExam] = useState("JKSSB JA");
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const examDropdownRef = useRef(null);
  const examTriggerRef = useRef(null);
  const examRadioRefs = useRef([]);
  const [opened, setOpened] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { isOnline } = useOfflineStorage();


  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/question-bank`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || "Could not load the server question bank.");
      }
      if (!Array.isArray(body.files)) throw new Error("Invalid question-bank response from server.");
      setFiles(body.files);
      setSelectedNames(old => old.filter(name => body.files.some(f => f.filename === name)));
    } catch (loadError) {
      setError(loadError.message || "Could not connect to the server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    const loadTheme = async () => {
      const savedDarkMode = await dataManager.getUserSetting("darkMode", false);
      setIsDarkMode(savedDarkMode);
    };
    loadTheme();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-mode", isDarkMode);
    document.body.classList.toggle("dark-mode", isDarkMode);
  }, [isDarkMode]);

  const toggleDarkMode = async () => {
    const nextDarkMode = !isDarkMode;
    setIsDarkMode(nextDarkMode);
    await dataManager.setUserSetting("darkMode", nextDarkMode);
  };

  const toggleFile = (filename) => {
    setSelectedNames((current) =>
      current.includes(filename)
        ? current.filter((name) => name !== filename)
        : [...current, filename],
    );
  };

  const examOptions = [...new Set(["JKSSB JA", "JKSSB Constable", "JKSSB FAA", ...files.flatMap(f => Array.isArray(f.metadata?.exams) ? f.metadata.exams : [])])];
  const examChoices = [{ value: "all", label: "All Exams", icon: "layers" },
    ...examOptions.map(name => ({ value: name, label: name, icon: name === "JKSSB Constable" ? "shield" : name === "JKSSB FAA" ? "calculator" : "file" }))];
  const selectExam = value => {
    if (value !== exam) {
      setExam(value);
      setSelectedNames([]);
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
  const examFiles = files.filter(f => exam === "all" || f.metadata?.exams?.includes(exam));
  const titleOf = f => f.metadata?.title || f.filename;
  const indexOf = f => {
    const parts = Array.isArray(f.metadata?.index) ? f.metadata.index.filter(x => typeof x === "string" && x.trim()).map(x => x.trim()) : [];
    return parts.length ? parts : ["Other Question Banks"];
  };
  const count = items => items.reduce((sum, f) => sum + (Number(f.questionCount) || 0), 0);
  const subjects = new Set(examFiles.map(f => indexOf(f)[0])).size;
  // Comma-separated terms use OR matching; spaces inside each term remain a phrase.
  const searchTerms = [...new Set(searchTerm.split(",").map(term => term.trim().toLowerCase()).filter(Boolean))];
  const isSearching = searchTerms.length > 0;
  const filteredFiles = examFiles.filter(f => {
    const searchable = [titleOf(f), f.filename, ...indexOf(f)].join(" ").toLowerCase();
    return !isSearching || searchTerms.some(term => searchable.includes(term));
  });
  const selectedFiles = examFiles.filter(f => selectedNames.includes(f.filename));
  const tree = { children: new Map(), files: [] };
  for (const file of filteredFiles) {
    let node = tree;
    for (const name of indexOf(file)) {
      if (!node.children.has(name)) node.children.set(name, { children: new Map(), files: [] });
      node = node.children.get(name);
    }
    node.files.push(file);
  }
  const folderCount = node => count(node.files) + [...node.children.values()].reduce((sum, child) => sum + folderCount(child), 0);
  const folderKeys = (node, prefix = []) => [...node.children].flatMap(([name, child]) => {
    const parts = [...prefix, name];
    return [JSON.stringify(parts), ...folderKeys(child, parts)];
  });
  const keys = folderKeys(tree);
  const allOpen = keys.length > 0 && keys.every(key => opened.has(key));
  const renderTree = (node, prefix = []) => <>
    {[...node.children].sort(([a],[b]) => a === "Other Question Banks" ? 1 : b === "Other Question Banks" ? -1 : a.localeCompare(b)).map(([name, child]) => {
      const parts = [...prefix, name];
      const key = JSON.stringify(parts);
      const expanded = opened.has(key) || isSearching;
      return <div key={key} className="vn-topic-folder">
        <button type="button" className="vn-folder-button" aria-expanded={expanded} onClick={() => setOpened(old => { const next = new Set(old); if(next.has(key)) next.delete(key); else next.add(key); return next; })}>
          <DashboardIcon name={expanded ? "folderOpen" : "folder"} className="vn-folder-icon" />
          <span className="vn-folder-text"><strong>{name}</strong></span>
          <span className="vn-folder-count" title="Total MCQs" aria-label={`${folderCount(child)} MCQs`}>{folderCount(child).toLocaleString("en-IN")}</span>
          <DashboardIcon name="right" className="vn-chevron" />
        </button>
        <div className={`vn-topic-branch${expanded ? " vn-branch-open" : ""}`} inert={!expanded} aria-hidden={!expanded}>
          <div className="vn-topic-clip">
            <div className="vn-topic-children">{renderTree(child, parts)}</div>
          </div>
        </div>
      </div>;
    })}
    {[...node.files].sort((a,b) => titleOf(a).localeCompare(titleOf(b))).map(file => (
      <label key={file.filename} className={`vn-topic-file${selectedNames.includes(file.filename) ? " vn-file-selected" : ""}`}>
        <DashboardIcon name="file" className="vn-file-icon" />
        <span className="vn-file-title"><strong>{titleOf(file)}</strong><small>{file.imageCount ? file.imageCount + " images" : ""}</small></span>
        <span className="vn-file-count" title="Total MCQs">{file.questionCount}</span>
        <input type="checkbox" aria-label={`Select ${titleOf(file)}`} checked={selectedNames.includes(file.filename)} onChange={() => toggleFile(file.filename)} />
      </label>
    ))}
  </>;

  const continueToSetup = async () => {
    const selectedFiles = examFiles
      .filter((file) => selectedNames.includes(file.filename))
      .map((file) => ({
        name: file.filename,
        questionCount: file.questionCount,
        levelCounts: file.levelCounts,
        imageCount: file.imageCount,
        serverSource: true,
      }));

    if (selectedFiles.length === 0) {
      setError("Select at least one server file for the quiz.");
      return;
    }

    setError("");
    try {
      const saved = await dataManager.setExamData("quizData", selectedFiles);
      if (!saved) throw new Error("Could not save the small setup metadata.");
      navigate("/sections");
    } catch (setupError) {
      setError(setupError.message || "Could not open quiz setup.");
    }
  };

  return (
    <main className={`server-data-page${isDarkMode ? " dark-mode" : ""}`}>
      <style>{dashboardCss}</style>
      <AppHeader
        isOnline={isOnline}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        onLibraryAction={() => navigate("/?mode=upload")}
        libraryIcon="upload"
        libraryTitle="Open Upload Files"
      />
      <section className="server-data-panel vn-exam-panel">
        <h1>🎓 Vidya Neer</h1>
        <p className="vn-eyebrow">EXAM PREPARATION</p>
        <label className="vn-exam-label" id="vn-exam-label" htmlFor="vn-exam">Select Exam</label>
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
        </div>
        <div className="vn-stat-grid">
          {[[subjects,"Subjects","folder"],[examFiles.length,"Topics","book"],[count(examFiles),"MCQ'S","clipboard"]].map(([value,label,icon]) => <div key={label} className="vn-stat-cell"><div className="vn-stat-value"><DashboardIcon name={icon} className="vn-stat-icon" /><strong>{loading ? "—" : value.toLocaleString("en-IN")}</strong></div><span className="vn-stat-label">{label}</span></div>)}
        </div>
        <div className="vn-search-row">
          <input aria-label="Search topics" placeholder="Search topics (e.g. Excel, Word)" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} />
          <button type="button" className="vn-refresh-icon" aria-label="Refresh topics" title="Refresh topics" onClick={loadFiles} disabled={loading}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 12-2l2 6M4 12l2 6a7 7 0 0 0 12-2"/></svg></button>
        </div>
        {!loading && files.some(f => !f.metadata) && <p role="alert">Some server files are missing metadata. Check the deployed server branch and question-bank directory.</p>}
        {error && <pre className="server-message error" role="alert">{error}</pre>}
        <div className="vn-browse"><span className="vn-browse-title"><DashboardIcon name="notebookTabs" /><strong>Browse Subjects</strong></span><button type="button" className="vn-expand-toggle" aria-label={allOpen ? "Collapse All" : "Expand All"} title={allOpen ? "Collapse All" : "Expand All"} disabled={!keys.length || isSearching} onClick={()=>setOpened(allOpen ? new Set() : new Set(keys))}><DashboardIcon name={allOpen ? "collapse" : "expand"} /></button></div>
        {loading ? <div className="vn-loading" role="status">{[1,2,3].map(i=><div key={i}/>)}<span>Loading server topics…</span></div> : filteredFiles.length ? <div className="vn-topic-tree">{renderTree(tree)}</div> : <div className="vn-empty">{error ? "Unable to load topics. Try Refresh." : "No matching topics found."}</div>}
        <div className="vn-selected"><span>{selectedFiles.length} {selectedFiles.length === 1 ? "Topic" : "Topics"} Selected</span><strong>{count(selectedFiles)} MCQ'S</strong></div>
        {selectedFiles.length > 0 && <>
          <div className="vn-selected-scroll" role="region" aria-label="Selected topics" tabIndex={0}>
            {selectedFiles.map(file => <div className="vn-selected-chip" key={file.filename}><DashboardIcon name="file" className="vn-chip-icon" /><span>{titleOf(file)} ({file.questionCount})</span><button type="button" aria-label={`Remove ${titleOf(file)}`} onClick={()=>toggleFile(file.filename)}><DashboardIcon name="close" /></button></div>)}
          </div>
        </>}
        <div className="action-section">
          <button type="button" className="vn-continue-btn" onClick={continueToSetup} disabled={!selectedFiles.length || loading}>
            <span className="vn-continue-symbol"><DashboardIcon name="clipboard" /></span>
            <span className="vn-continue-copy">
              <strong>Continue with {selectedFiles.length} {selectedFiles.length === 1 ? "topic" : "topics"}</strong>
              <small>{count(selectedFiles).toLocaleString("en-IN")} MCQs · Section Setup</small>
            </span>
            <DashboardIcon name="arrowRight" className="vn-continue-arrow" />
          </button>
        </div>
        <p className="server-selection-note">Only the selected quiz and required images are saved in this browser.</p>
      </section>
    </main>
  );
}

export default ServerDataPage;
