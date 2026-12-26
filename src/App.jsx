
import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import UploadPage from './pages/UploadPage';
import SectionSetupPage from './pages/SectionSetupPage';
import ExamPage from './pages/ExamPage';
import ResultPage from './pages/ResultPage';
import QuestionExtractorPage from './pages/QuestionExtractorPage';
import ServerDataPage from './pages/ServerDataPage';
import dataManager from './utils/dataManager';
import './App.css';
import StudentAccount from './pages/StudentAccount';
import BookmarksPage from './pages/BookmarksPage';
import WrongQuestionsPage from './pages/WrongQuestionsPage';
import SubmissionRecovery from './components/SubmissionRecovery';
import StudentHome from './pages/StudentHome';
import { studentToken } from './services/studentStudyApi';
import StudentDashboard from './pages/StudentDashboard';
import QuizHistoryPage from './pages/QuizHistoryPage';
import MockTestSetup from './pages/MockTestSetup';
import PerformanceAnalysis from './pages/PerformanceAnalysis';
import SmartRevision from './pages/SmartRevision';
import { StudentNavigationFrame } from './components/StudentNavigation';
import ResumeQuizPage from './pages/ResumeQuizPage';
import FullscreenControl from './components/FullscreenControl';

function HomePage() {
  const { search } = useLocation();
  const mode = new URLSearchParams(search).get("mode");
  return mode === "upload" ? <UploadPage /> : mode === "quick" || !studentToken() ? <ServerDataPage /> : <StudentHome />;
}

function App() {
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initializeApp = async () => {
      try {
        console.log('Starting IndexedDB-only application...');
        
        // Initialize IndexedDB with default settings
        await dataManager.initializeApp();
        
        console.log('Application initialized successfully - using IndexedDB exclusively');
      } catch (error) {
        console.error('Error during app initialization:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initializeApp();
  }, []);

  if (isLoading) {
    return (
      <div role="status" aria-live="polite" style={{ minHeight: "100dvh", display: "grid", placeContent: "center", textAlign: "center", gap: "12px" }}>
        <strong style={{ color: "#7060cb", fontSize: "1.25rem" }}>Vidya Neer</strong>
        <span>Loading...</span>
      </div>
    );
  }

  return (
    <Router>
      <StudentNavigationFrame>
        <SubmissionRecovery />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/bookmarks" element={<BookmarksPage />} />
          <Route path="/wrong-questions" element={<WrongQuestionsPage />} />
          <Route path="/dashboard" element={<StudentDashboard />} />
          <Route path="/history" element={<QuizHistoryPage />} />
          <Route path="/mock-test" element={<MockTestSetup />} />
          <Route path="/analytics" element={<PerformanceAnalysis />} />
          <Route path="/revision" element={<SmartRevision />} />
          <Route path="/resume" element={<ResumeQuizPage />} />
          {["/login","/signup","/forgot-password","/reset-password","/verify-email","/profile"].map(path => <Route key={path} path={path} element={<StudentAccount />} />)}
          <Route path="/sections" element={<SectionSetupPage />} />
          <Route path="/exam" element={<ExamPage />} />
          <Route path="/result" element={<ResultPage />} />
          <Route path="/extract" element={<QuestionExtractorPage />} />
          <Route path="/server-data" element={<HomePage />} />
        </Routes>
        <FullscreenControl />
      </StudentNavigationFrame>
    </Router>
  );
}

export default App;
