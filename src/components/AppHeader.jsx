import React from "react";
import "./styles/AppHeader.css";

const glyphs = {
  cap: <><path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c4 3 8 3 12 0v-5M22 10v7"/></>,
  moon: <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></>,
};
function HeaderIcon({ name }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[name]}</svg>;
}

function AppHeader({
  isOnline,
  isDarkMode,
  onToggleDarkMode,
  onLibraryAction,
  libraryIcon = "upload",
  libraryTitle = "Open Upload Files",
}) {
  const connection = isOnline ? "Online" : "Offline";
  const themeLabel = isDarkMode ? "Switch to light mode" : "Switch to dark mode";
  return (
    <header className="app-header">
      <div className="app-header-title">
        <span className="app-header-title-icon"><HeaderIcon name="cap" /></span>
        <span className="app-header-title-text">Vidya Neer</span>
      </div>
      <div className="app-header-controls">
        <div className="app-header-connection" role="status" aria-label={connection} title={connection}>
          <span className={`app-header-status-dot ${isOnline ? "online" : "offline"}`} aria-hidden="true" />
        </div>
        <button type="button" className="app-header-button app-header-theme-button" onClick={onToggleDarkMode} title={themeLabel} aria-label={themeLabel}>
          <HeaderIcon name={isDarkMode ? "sun" : "moon"} />
        </button>
        <button type="button" className="app-header-button app-header-library-button" onClick={onLibraryAction} title={libraryTitle} aria-label={libraryTitle}>
          <HeaderIcon name={libraryIcon} />
        </button>
      </div>
    </header>
  );
}

export default AppHeader;
