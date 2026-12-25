import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import useOfflineStorage from "../hooks/useOfflineStorage";
import dataManager from "../utils/dataManager";
import { openDb } from "../utils/indexedDB";
import "../styles/ServerDataPage.css";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "https://vidyaneer.onvoroa.com").replace(/\/+$/, "");

async function clearObjectStore(db, storeName) {
  if (!db.objectStoreNames.contains(storeName)) return;

  await new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const request = transaction.objectStore(storeName).clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

function ServerDataPage() {
  const [files, setFiles] = useState([]);
  const [selectedNames, setSelectedNames] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [exam, setExam] = useState("all");
  const [opened, setOpened] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [message, setMessage] = useState("");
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
  const examFiles = files.filter(f => exam === "all" || f.metadata?.exams?.includes(exam));
  const titleOf = f => f.metadata?.title || f.filename;
  const indexOf = f => {
    const parts = Array.isArray(f.metadata?.index) ? f.metadata.index.filter(x => typeof x === "string" && x.trim()).map(x => x.trim()) : [];
    return parts.length ? parts : ["Other Question Banks"];
  };
  const count = items => items.reduce((sum, f) => sum + (Number(f.questionCount) || 0), 0);
  const subjects = new Set(examFiles.map(f => indexOf(f)[0])).size;
  const filteredFiles = examFiles.filter(f => [titleOf(f), f.filename, ...indexOf(f)].join(" ").toLowerCase().includes(searchTerm.trim().toLowerCase()));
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
      const expanded = opened.has(key) || Boolean(searchTerm.trim());
      return <div key={key} className="vn-topic-folder">
        <button type="button" className="vn-folder-button" aria-expanded={expanded} onClick={() => setOpened(old => { const next = new Set(old); if(next.has(key)) next.delete(key); else next.add(key); return next; })}>
          <span aria-hidden="true" className="vn-chevron">{expanded ? "⌄" : "›"}</span>
          <span aria-hidden="true" className="vn-folder-icon">📁</span>
          <span className="vn-folder-text"><strong>{name}</strong><small>{folderCount(child).toLocaleString("en-IN")} MCQ'S</small></span>
        </button>
        {expanded && <div className="vn-topic-children">{renderTree(child, parts)}</div>}
      </div>;
    })}
    {[...node.files].sort((a,b) => titleOf(a).localeCompare(titleOf(b))).map(file => (
      <label key={file.filename} className={`vn-topic-file${selectedNames.includes(file.filename) ? " vn-file-selected" : ""}`}>
        <input type="checkbox" checked={selectedNames.includes(file.filename)} onChange={() => toggleFile(file.filename)} />
        <span><strong>{titleOf(file)}</strong><small>{file.imageCount ? file.imageCount + " images" : ""}</small></span>
        <span className="vn-file-count">{file.questionCount}</span>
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

  const clearOldBrowserBank = async () => {
    const hasSavedQuiz = (await dataManager.getExamData("finalQuiz"))?.length > 0;
    const details = hasSavedQuiz
      ? "This clears the old full question-bank cache and setup copy from this browser. Your saved quiz, results, settings, and quiz images will be kept."
      : "This clears the old full question-bank cache, setup copy, and cached images from this browser. Your settings and results will be kept.";

    if (!window.confirm(`${details}\n\nContinue?`)) return;

    setError("");
    setMessage("");
    try {
      const db = await openDb();
      await clearObjectStore(db, "jsonFiles");
      await dataManager.deleteExamData("quizData");

      if (!hasSavedQuiz) {
        await clearObjectStore(db, "jsonImages");
        await dataManager.deleteExamData("fileImageMap");
      }

      setMessage(
        hasSavedQuiz
          ? "Old question-bank data cleared. The current quiz and its images were kept."
          : "Old question-bank and image caches cleared. Settings and results were kept.",
      );
    } catch (clearError) {
      setError(clearError.message || "Could not clear the old browser cache.");
    }
  };

  return (
    <main className={`server-data-page${isDarkMode ? " dark-mode" : ""}`}>
      <AppHeader
        isOnline={isOnline}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        onLibraryAction={() => navigate("/?mode=local")}
        libraryIcon="🗄️"
        libraryTitle="Open Local File List"
      />
      <section className="server-data-panel vn-exam-panel">
        <h1>🎓 Vidya Neer</h1>
        <p className="vn-eyebrow">EXAM PREPARATION</p>
        <label className="vn-exam-label" htmlFor="vn-exam">Select Exam</label>
        <select id="vn-exam" aria-label="Select exam" className="vn-exam-select" value={exam} onChange={e => { setExam(e.target.value); setSelectedNames([]); setOpened(new Set()); }}>
          <option value="all">All Exams</option>
          {examOptions.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <div className="vn-stat-grid">
          {[[subjects,"Subjects","📁"],[examFiles.length,"Topics","📖"],[count(examFiles),"MCQ'S","📝"]].map(([value,label,icon]) => <div key={label}><span aria-hidden="true" className="vn-stat-icon">{icon}</span><strong>{loading ? "—" : value.toLocaleString("en-IN")}</strong><span>{label}</span></div>)}
        </div>
        <div className="vn-search-row">
          <input aria-label="Search topics" placeholder="Search topics..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} />
          <button type="button" className="vn-refresh-icon" aria-label="Refresh topics" title="Refresh topics" onClick={loadFiles} disabled={loading}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 12-2l2 6M4 12l2 6a7 7 0 0 0 12-2"/></svg></button>
        </div>
        {!loading && files.some(f => !f.metadata) && <p role="alert">Some server files are missing metadata. Check the deployed server branch and question-bank directory.</p>}
        {message && <p className="server-message success">{message}</p>}
        {error && <pre className="server-message error" role="alert">{error}</pre>}
        <div className="vn-browse"><strong>Browse Subjects</strong><button type="button" disabled={!keys.length || Boolean(searchTerm.trim())} onClick={()=>setOpened(allOpen ? new Set() : new Set(keys))}>{allOpen ? "Collapse All" : "Expand All"}</button></div>
        {loading ? <div className="vn-loading" role="status">{[1,2,3].map(i=><div key={i}/>)}<span>Loading server topics…</span></div> : filteredFiles.length ? <div className="vn-topic-tree">{renderTree(tree)}</div> : <div className="vn-empty">{error ? "Unable to load topics. Try Refresh." : "No matching topics found."}</div>}
        <div className="vn-selected"><span>{selectedFiles.length} {selectedFiles.length === 1 ? "Topic" : "Topics"} Selected</span><strong>{count(selectedFiles)} MCQ'S</strong></div>
        {selectedFiles.length > 0 && <>
          <div className="vn-selected-scroll" role="region" aria-label="Selected topics" tabIndex={0}>
            {selectedFiles.map(file => <div className="vn-selected-chip" key={file.filename}><span>{titleOf(file)} ({file.questionCount})</span><button type="button" aria-label={`Remove ${titleOf(file)}`} onClick={()=>toggleFile(file.filename)}>×</button></div>)}
          </div>
          <div className="vn-clear-row"><button type="button" onClick={()=>setSelectedNames([])}>Clear All</button></div>
        </>}
        <div className="action-section">
          <button type="button" className="vn-continue-btn" onClick={continueToSetup} disabled={!selectedFiles.length || loading}>Continue with {selectedFiles.length} {selectedFiles.length === 1 ? "topic" : "topics"} →</button>
        </div>
        <p className="server-selection-note">Only the selected quiz and required images are saved in this browser.</p>
        <div className="browser-cache-card">
          <div>
            <h3>Free space on this browser</h3>
            <p>
              This removes the old full question-bank copy after you have
              stored the files on the server. Existing settings and results are
              preserved.
            </p>
          </div>
          <button
            type="button"
            className="server-danger-button"
            onClick={clearOldBrowserBank}
            disabled={files.length === 0}
          >
            Clear old local bank cache
          </button>
        </div>
      </section>
    </main>
  );
}

export default ServerDataPage;
