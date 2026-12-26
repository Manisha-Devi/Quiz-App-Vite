import StudentBookmark from "../components/StudentBookmark";
import {studentToken,sessionFingerprint} from "../services/studentStudyApi";

import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSwipeable } from 'react-swipeable';
import QuestionCard from '../components/QuestionCard';
import dataManager from '../utils/dataManager';
import { shuffleAnswerOptions } from '../utils/shuffleAnswerOptions';
import '../styles/ResultPage.css';

function ResultPage() {
  const [mock,setMock]=useState(null);
  const [mockCloud,setMockCloud]=useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [reviewMarks, setReviewMarks] = useState({});
  const [currentFilter, setCurrentFilter] = useState('all');
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isBoldMode, setIsBoldMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPerformanceChart, setShowPerformanceChart] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [retryMode, setRetryMode] = useState(false);
  const [retryAnswers, setRetryAnswers] = useState({});
  const [retryCompleted, setRetryCompleted] = useState({});
  const navigate = useNavigate();

  // Function to process questions and replace image references with actual data
  const processQuestionsWithImages = async (questions, fileImageMap) => {
    const processedQuestions = [];
    
    for (const question of questions) {
      const processedQuestion = { ...question };
      
      // Process question text
      if (question.question) {
        processedQuestion.question = await replaceImageReferences(question.question, fileImageMap);
      }
      
      // Process options
      if (question.options && Array.isArray(question.options)) {
        processedQuestion.options = await Promise.all(
          question.options.map(option => replaceImageReferences(option, fileImageMap))
        );
      }
      
      // Process explanation
      if (question.explanation) {
        processedQuestion.explanation = await replaceImageReferences(question.explanation, fileImageMap);
      }
      
      processedQuestions.push(processedQuestion);
    }
    
    return processedQuestions;
  };

  // Function to replace image references with actual image data
  const replaceImageReferences = async (text, fileImageMap) => {
    if (!text || typeof text !== 'string') return text;
    
    // Find img tags with id attributes
    const imgRegex = /<img[^>]*id=['"]([^'"]*?)['"][^>]*>/g;
    let processedText = text;
    let match;
    
    while ((match = imgRegex.exec(text)) !== null) {
      const imageName = match[1];
      console.log(`Looking for image: ${imageName}`);
      
      // Search for image in fileImageMap
      let imageData = null;
      for (const [fileName, images] of Object.entries(fileImageMap)) {
        if (images && Array.isArray(images)) {
          const foundImage = images.find(img => 
            img.name === imageName || 
            img.name === imageName.replace('.png', '') ||
            img.name === imageName.replace('.jpg', '') ||
            img.name === imageName.replace('.jpeg', '')
          );
          if (foundImage) {
            imageData = foundImage.data;
            console.log(`Found image ${imageName} in ${fileName}`);
            break;
          }
        }
      }
      
      // If not found in fileImageMap, try IndexedDB jsonImages store
      if (!imageData) {
        try {
          // Try different JSON file names
          const possibleJsonNames = ['Image_Demo', 'KaTeX Demo', 'Art and Culture jk'];
          for (const jsonName of possibleJsonNames) {
            imageData = await dataManager.getImageFromJSONImagesStore(jsonName, imageName);
            if (imageData) {
              console.log(`Found image ${imageName} in jsonImages store for ${jsonName}`);
              break;
            }
            
            // Also try without file extension
            const nameWithoutExt = imageName.replace(/\.(png|jpg|jpeg)$/i, '');
            imageData = await dataManager.getImageFromJSONImagesStore(jsonName, nameWithoutExt);
            if (imageData) {
              console.log(`Found image ${nameWithoutExt} in jsonImages store for ${jsonName}`);
              break;
            }
          }
        } catch (error) {
          console.error(`Error fetching image ${imageName} from jsonImages store:`, error);
        }
      }
      
      if (imageData) {
        // Replace the img tag with the actual image data
        const newImgTag = match[0].replace(/id=['"][^'"]*['"]/, `src="${imageData}"`);
        processedText = processedText.replace(match[0], newImgTag);
        console.log(`✅ Replaced image reference for ${imageName}`);
      } else {
        console.warn(`❌ Image not found: ${imageName}`);
      }
    }
    
    return processedText;
  };

  useEffect(() => {
    const loadResultData = async () => {
      try {
        // Ensure IndexedDB-only operations
        await dataManager.enforceIndexedDBOnly();
        
        const [
          questions,
          answers,
          reviewMarks,
          retryMode,
          retryAnswers,
          retryCompleted,
          darkMode,
          boldMode,
          fileImageMap
        ] = await Promise.all([
          dataManager.getExamData('finalQuiz'),
          dataManager.getExamResults('examAnswers'),
          dataManager.getExamResults('reviewMarks'),
          dataManager.getUserSetting('retryMode', false),
          dataManager.getExamResults('retryAnswers'),
          dataManager.getExamResults('retryCompleted'),
          dataManager.getUserSetting('darkMode', false),
          dataManager.getUserSetting('boldMode', false),
          dataManager.getFileImageMap()
        ]);

        console.log('Data loaded in ResultPage:', {
          questionsCount: questions?.length || 0,
          answersCount: Object.keys(answers || {}).length,
          reviewMarksCount: Object.keys(reviewMarks || {}).length,
          imageMapKeys: Object.keys(fileImageMap || {})
        });

        // Process questions and replace image references with actual image data
        const processedQuestions = await processQuestionsWithImages(questions || [], fileImageMap || {});

        const config=(await dataManager.getExamData('examMeta'))?.mock||null;
        setMock(config);
        if(config) setMockCloud(await dataManager.getExamResults('mockCloud:'+config.attemptId));
        setQuestions(processedQuestions);
        setAnswers(answers || {});
        setReviewMarks(reviewMarks || {});
        setRetryMode(retryMode || false);
        setRetryAnswers(retryAnswers || {});
        setRetryCompleted(retryCompleted || {});
        setIsDarkMode(darkMode || false);
        setIsBoldMode(boldMode || false);
        
        console.log('ResultPage loaded - using IndexedDB exclusively');
      } catch (error) {
        console.error('Error loading result data:', error);
      }
    };

    loadResultData();
  }, []);

  // Prevent browser back button and redirect to UploadPage
  useEffect(() => {
    // Push current state to prevent back navigation
    window.history.pushState(null, null, window.location.pathname);
    
    const handlePopState = (event) => {
      event.preventDefault();
      
      // Always redirect to UploadPage when back is pressed
      navigate('/', { replace: true });
    };

    window.addEventListener('popstate', handlePopState);
    
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [navigate]);

  // Sync bold mode with document classes
  useEffect(() => {
    if (isBoldMode) {
      document.documentElement.classList.add('bold-mode');
      document.body.classList.add('bold-mode');
    } else {
      document.documentElement.classList.remove('bold-mode');
      document.body.classList.remove('bold-mode');
    }
  }, [isBoldMode]);

  const toggleDarkMode = useCallback(async () => {
    const newDarkMode = !isDarkMode;
    setIsDarkMode(newDarkMode);
    await dataManager.setUserSetting('darkMode', newDarkMode);
  }, [isDarkMode]);

  const toggleBoldMode = useCallback(async () => {
    const newBoldMode = !isBoldMode;
    setIsBoldMode(newBoldMode);
    await dataManager.setUserSetting('boldMode', newBoldMode);

    // Force re-render by updating document class
    if (newBoldMode) {
      document.documentElement.classList.add('bold-mode');
      document.body.classList.add('bold-mode');
    } else {
      document.documentElement.classList.remove('bold-mode');
      document.body.classList.remove('bold-mode');
    }
  }, [isBoldMode]);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
    setIsFullscreen(!isFullscreen);
  }, [isFullscreen]);

  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.key.toLowerCase() === 'm') {
        toggleDarkMode();
      }
      if (e.key.toLowerCase() === 'b') {
        toggleBoldMode();
      }
      if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [toggleDarkMode, toggleBoldMode, toggleFullscreen]);

  const handlePerformanceToggle = useCallback(() => {
    setShowPerformanceChart(prev => !prev);
  }, []);

  const calculateStats = () => {
    let correct = 0, incorrect = 0, skipped = 0, total = questions.length;
    
    questions.forEach((q, idx) => {
      const userAnswer = answers[idx];
      if (userAnswer === undefined) {
        skipped++;
      } else if (userAnswer === q.answer) {
        correct++;
      } else {
        incorrect++;
      }
    });

    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { correct, incorrect, skipped, total, percentage };
  };

  const getQuestionStatus = (idx) => {
    const userAnswer = answers[idx];
    if (userAnswer === undefined) return 'skipped';
    return userAnswer === questions[idx].answer ? 'correct' : 'incorrect';
  };

  const handleRetryAnswer = async (questionIndex, selectedOption) => {
    const newRetryAnswers = { ...retryAnswers, [questionIndex]: selectedOption };
    const newRetryCompleted = { ...retryCompleted, [questionIndex]: true };
    setRetryAnswers(newRetryAnswers);
    setRetryCompleted(newRetryCompleted);
    await Promise.all([
      dataManager.setExamResults('retryAnswers', newRetryAnswers),
      dataManager.setExamResults('retryCompleted', newRetryCompleted)
    ]);
  };

  const filteredQuestions = questions.filter((q, idx) => {
    const status = getQuestionStatus(idx);
    
    // If filter is 'all', show all questions
    if (currentFilter === 'all') return true;
    
    // For other filters, only show questions that match the current filter
    return status === currentFilter;
  });

  const goToNextQuestion = useCallback(() => {
    if (currentQuestionIndex < filteredQuestions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
    }
  }, [currentQuestionIndex, filteredQuestions.length]);

  const goToPrevQuestion = useCallback(() => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(prev => prev - 1);
    }
  }, [currentQuestionIndex]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: goToNextQuestion,
    onSwipedRight: goToPrevQuestion,
    trackTouch: true,
    preventScrollOnSwipe: true,
  });

  // Keyboard navigation
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.key === 'ArrowLeft') {
        goToPrevQuestion();
      } else if (e.key === 'ArrowRight') {
        goToNextQuestion();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [goToPrevQuestion, goToNextQuestion]);

  // Reset current question index when filter changes
  useEffect(() => {
    setCurrentQuestionIndex(0);
  }, [currentFilter]);

  const stats = calculateStats();

  const PerformanceChart = () => {
    const radius = 60;
    const circumference = 2 * Math.PI * radius;
    const strokeDasharray = circumference;
    const strokeDashoffset = circumference - (stats.percentage / 100) * circumference;

    return (
      <div className="performance-dashboard">
        <div className="performance-charts">
          {/* Circular Progress Chart */}
          <div className="circular-progress-container">
            <div className="circular-progress">
              <svg viewBox="0 0 140 140" width="140" height="140" className="progress-ring" aria-hidden="true">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  stroke="#e0e0e0"
                  strokeWidth="8"
                  fill="transparent"
                  className="progress-ring-background"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  stroke="#4CAF50"
                  strokeWidth="8"
                  fill="transparent"
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="progress-ring-progress"
                  transform="rotate(-90 70 70)"
                />
              </svg>
              <div className="progress-text">
                <span className="progress-percentage">{stats.percentage}%</span>
                <span className="progress-label">Score</span>
              </div>
            </div>
          </div>

          {mock&&<div style={{padding:14,textAlign:"center"}}><strong>Mock Test Marks: {Number((stats.correct*mock.marks-stats.incorrect*mock.penalty).toFixed(2))} / {stats.total*mock.marks}</strong><p>Correct +{mock.marks} · Incorrect −{mock.penalty} · Skipped 0</p><p>{mockCloud?'Cloud marks: '+mockCloud.marks+' / '+mockCloud.maxMarks:'Cloud submission not confirmed. Local marks may differ from the server result.'}</p></div>}
          {/* Performance Statistics */}
          <div className="performance-stats">
            <div className="stat-item correct-stat">
              <div className="stat-number">{stats.correct}</div>
              <div className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></div>
              <div className="stat-label">Correct</div>
            </div>
            <div className="stat-item incorrect-stat">
              <div className="stat-number">{stats.incorrect}</div>
              <div className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg></div>
              <div className="stat-label">Incorrect</div>
            </div>
            <div className="stat-item skipped-stat">
              <div className="stat-number">{stats.skipped}</div>
              <div className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg></div>
              <div className="stat-label">Skipped</div>
            </div>
            <div className="stat-item total-stat">
              <div className="stat-number">{stats.total}</div>
              <div className="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6m-6 4h6"/></svg></div>
              <div className="stat-label">Total</div>
            </div>
          </div>

          {/* Visual Breakdown Bar */}
          <div className="breakdown-bar-container">
            <div className="breakdown-title">Question Breakdown</div>
            <div className="breakdown-bar">
              <div 
                className="breakdown-segment correct-segment" 
                style={{ width: `${(stats.correct / (stats.total || 1)) * 100}%` }}
                title={`${stats.correct} Correct (${Math.round((stats.correct / (stats.total || 1)) * 100)}%)`}
              ></div>
              <div 
                className="breakdown-segment incorrect-segment" 
                style={{ width: `${(stats.incorrect / (stats.total || 1)) * 100}%` }}
                title={`${stats.incorrect} Incorrect (${Math.round((stats.incorrect / (stats.total || 1)) * 100)}%)`}
              ></div>
              <div 
                className="breakdown-segment skipped-segment" 
                style={{ width: `${(stats.skipped / (stats.total || 1)) * 100}%` }}
                title={`${stats.skipped} Skipped (${Math.round((stats.skipped / (stats.total || 1)) * 100)}%)`}
              ></div>
            </div>
            <div className="breakdown-legend">
              <div className="legend-item">
                <div className="legend-color correct-color"></div>
                <span>Correct ({Math.round((stats.correct / (stats.total || 1)) * 100)}%)</span>
              </div>
              <div className="legend-item">
                <div className="legend-color incorrect-color"></div>
                <span>Incorrect ({Math.round((stats.incorrect / (stats.total || 1)) * 100)}%)</span>
              </div>
              <div className="legend-item">
                <div className="legend-color skipped-color"></div>
                <span>Skipped ({Math.round((stats.skipped / (stats.total || 1)) * 100)}%)</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  

  return (
    <div className={`result-page ${isDarkMode ? 'dark-mode' : ''} ${isBoldMode ? 'bold-mode' : ''}`}>
      {/* Top Header Bar similar to ExamPage */}
      <header className="result-header">
        <div className="page-title">
          <span className="title-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 20V12m7 8V4m7 16V8"/></svg>
          </span>
          <span className="title-text">Result</span>
        </div>
        <div className="header-controls">
          <div className="score-box" title="Score" aria-label={`Score: ${stats.percentage}%`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>
            <span className="score-percentage">{stats.percentage}%</span>
          </div>
          <button type="button" className="theme-toggle-btn" onClick={toggleDarkMode} title="Toggle Dark Mode" aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {isDarkMode ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></> : <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/>}
            </svg>
          </button>
          <button type="button" className={`bold-toggle-btn ${isBoldMode ? 'active' : ''}`} onClick={toggleBoldMode} title="Toggle Bold Mode" aria-label="Toggle bold mode" aria-pressed={isBoldMode}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 12h8a4 4 0 0 1 0 8H6V4h7a4 4 0 0 1 0 8"/></svg>
          </button>
        </div>
      </header>

      {/* Fixed Controls Section */}
      <div className="fixed-controls">
        <div className="filter-tabs" role="group" aria-label="Filter results">
          {[
            { key: 'all', label: 'All', count: stats.total },
            { key: 'correct', label: 'Correct', count: stats.correct },
            { key: 'incorrect', label: 'Incorrect', count: stats.incorrect },
            { key: 'skipped', label: 'Skipped', count: stats.skipped }
          ].map(filter => (
            <button
              key={filter.key}
              type="button"
              className={`filter-tab filter-${filter.key} ${currentFilter === filter.key ? 'active' : ''}`}
              aria-pressed={currentFilter === filter.key}
              onClick={() => setCurrentFilter(filter.key)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {filter.key === 'all' ? <><path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></> :
                  filter.key === 'correct' ? <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></> :
                  filter.key === 'incorrect' ? <><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></> :
                  <><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></>}
              </svg>
              <span>{filter.label} ({filter.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="main-content">
        {/* Single Question Card View */}
        <div className="single-question-container" {...swipeHandlers}>
          {filteredQuestions.length > 0 ? (
            <>
              <div className="question-navigation-header">
                <button 
                  type="button"
                  className="nav-arrow prev" 
                  onClick={goToPrevQuestion}
                  disabled={currentQuestionIndex === 0}
                  title="Previous Question (Left Arrow)"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
                  <span>Previous</span>
                </button>
                <div className="question-counter">
                  <strong>{currentQuestionIndex + 1}</strong><span>of {filteredQuestions.length}</span>
                </div>
                <button 
                  type="button"
                  className="nav-arrow next" 
                  onClick={goToNextQuestion}
                  disabled={currentQuestionIndex === filteredQuestions.length - 1}
                  title="Next Question (Right Arrow)"
                >
                  <span>Next</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                </button>
              </div>
              
              <div className="current-question-wrapper">
                {(() => {
                  const currentQuestion = filteredQuestions[currentQuestionIndex];
                  const actualIndex = questions.findIndex(question => question === currentQuestion);
                  
                  if (actualIndex === -1) {
                    return (
                      <div className="no-results">
                        <div className="no-results-icon">🔍</div>
                        <div className="no-results-text">Question not found</div>
                      </div>
                    );
                  }
                  
                  return (
                    <QuestionCard
                      key={`${actualIndex}-${currentFilter}`}
                      question={currentQuestion}
                      bookmarkControl={<StudentBookmark questionId={currentQuestion.questionId} iconOnly />}
                      index={actualIndex}
                      userAnswer={answers[actualIndex]}
                      reviewMarked={reviewMarks[actualIndex]}
                      retryMode={retryMode}
                      retryAnswer={retryAnswers[actualIndex]}
                      retryCompleted={retryCompleted[actualIndex]}
                      onRetryAnswer={handleRetryAnswer}
                    />
                  );
                })()}
              </div>
            </>
          ) : (
            <div className="no-results">
              <div className="no-results-icon">🔍</div>
              <div className="no-results-text">No questions found matching your criteria</div>
            </div>
          )}
        </div>

        {/* Performance Chart Toggle Slider */}
        <div className="performance-chart-toggle">
          <button type="button" className="toggle-slider-container" onClick={handlePerformanceToggle} aria-expanded={showPerformanceChart} aria-controls="result-performance-panel">
            <span className="analytics-title-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 20V12m7 8V4m7 16V8"/></svg></span>
            <span className="toggle-label">Performance Analytics</span>
            <span className="toggle-status">{showPerformanceChart ? 'Hide' : 'Show'}</span>
            <span className="analytics-chevron"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
          </button>
        </div>

        {/* Performance Dashboard - Conditional */}
        <div id="result-performance-panel" className={`performance-dashboard-wrapper ${showPerformanceChart ? 'analytics-open' : ''}`} aria-hidden={!showPerformanceChart} inert={!showPerformanceChart}>
          <div className="analytics-panel-inner">
            <PerformanceChart />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="action-buttons">
          <button type="button" className="btn-secondary" onClick={() => navigate('/')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z"/></svg>
            <span>Home</span>
          </button>
          <button type="button" className="btn-primary" onClick={async () => {
            try {
              if(mock){navigate('/mock-test');return;}
              const quiz = await dataManager.getExamData('finalQuiz');
              if (!Array.isArray(quiz) || quiz.length === 0) {
                alert('Original quiz is no longer available. Please create a new quiz.');
                return;
              }
              const previousMeta=await dataManager.getExamData('examMeta');
              const owner=studentToken(),fingerprint=owner?await sessionFingerprint(owner):null;
              const accountRetake=!!(previousMeta?.studentAttemptId&&fingerprint&&previousMeta.studentSession===fingerprint&&studentToken()===owner);
              const cleared = await Promise.all([
                ...['examState', 'examMeta'].map(key => dataManager.deleteExamData(key)),
                ...['examAnswers', 'reviewMarks', 'retryAnswers', 'retryCompleted',
                  'retryQuestions', 'currentRetryIndex', 'retryStats'].map(key => dataManager.deleteExamResults(key))
              ]);
              if (cleared.some(result => !result)) throw new Error('Could not reset quiz attempt.');
              if (await dataManager.getUserSetting('shuffleAnswerOptions', false)) {
                const saved = await dataManager.setExamData('finalQuiz', shuffleAnswerOptions(quiz));
                if (!saved) throw new Error('Could not save shuffled quiz.');
              }
              if(accountRetake){
                if(studentToken()!==owner)throw new Error('Student session changed.');
                if(!await dataManager.setExamData('examMeta',{startedAt:Date.now(),studentAttemptId:crypto.randomUUID(),studentVersion:0,studentSession:fingerprint}))throw new Error('Could not initialize account retake.');
              }
              navigate('/exam', { replace: true });
            } catch (error) {
              console.error('Retake quiz failed:', error);
              alert('Could not restart quiz. Please try again.');
            }
          }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M18 16a7 7 0 0 1-12 2l-2-6"/></svg>
            <span>Retake Quiz</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Button Container */}
      <div className="fullscreen-btn-container">
        <button type="button" className="fullscreen-btn" onClick={toggleFullscreen} title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"} aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}>
          <svg className="fullscreen-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={isFullscreen ? "M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6" : "M9 3H3v6m12-6h6v6M9 21H3v-6m12 6h6v-6"}/>
          </svg>
        </button>
      </div>
    </div>
  );
}

export default ResultPage;
