import StudentBookmark from "../components/StudentBookmark";
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MathJaxContext } from 'better-react-mathjax';
import { useSwipeable } from 'react-swipeable';
import QuestionViewer from '../components/QuestionViewer';
import QuestionNavigator from '../components/QuestionNavigator';
import DrawingOverlay from '../components/DrawingOverlay';
import dataManager from '../utils/dataManager';
import {createProgressSync,studentToken,sessionFingerprint,studyRequest,queuePracticeSubmission,retryPracticeSubmission} from "../services/studentStudyApi";
import '../styles/ExamPage.css';
import { storeData, getData, openDb } from '../utils/indexedDB';

function ExamPage() {
  const navigate = useNavigate();
  const [isFullscreen, setIsFullscreen] = useState(false); // Track fullscreen state
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isBoldMode, setIsBoldMode] = useState(false);

  const toggleFullscreen = () => {
    if (isFullscreen) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
    setIsFullscreen(!isFullscreen);
  };

  const toggleDarkMode = async () => {
    const newDarkMode = !isDarkMode;
    setIsDarkMode(newDarkMode);

    try {
      await storeData('userSettings', { id: 'darkMode', value: newDarkMode });
    } catch (error) {
      console.error('Error saving dark mode to IndexedDB:', error);
    }

    // Force re-render by updating document class
    if (newDarkMode) {
      document.documentElement.classList.add('dark-mode');
      document.body.classList.add('dark-mode');
    } else {
      document.documentElement.classList.remove('dark-mode');
      document.body.classList.remove('dark-mode');
    }
  };

  const toggleBoldMode = async () => {
    const newBoldMode = !isBoldMode;
    setIsBoldMode(newBoldMode);

    try {
      await storeData('userSettings', { id: 'boldMode', value: newBoldMode });
    } catch (error) {
      console.error('Error saving bold mode to IndexedDB:', error);
    }

    // Force re-render by updating document class
    if (newBoldMode) {
      document.documentElement.classList.add('bold-mode');
      document.body.classList.add('bold-mode');
    } else {
      document.documentElement.classList.remove('bold-mode');
      document.body.classList.remove('bold-mode');
    }
  };

  const [quizTime, setQuizTime] = useState(60);
  const [practiceMode, setPracticeMode] = useState(false);
  const [enableDrawing, setEnableDrawing] = useState(true);
  const [retryMode, setRetryMode] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [startTime, setStartTime] = useState(Date.now());
  const [elapsedTime, setElapsedTime] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [examFinished, setExamFinished] = useState(false);
  const [navigationHistory, setNavigationHistory] = useState([]);
  const [questionStartTimes, setQuestionStartTimes] = useState({});
  const [questionTimeSpent, setQuestionTimeSpent] = useState({});
  const [answers, setAnswers] = useState({});
  const [reviewMarks, setReviewMarks] = useState({});
  const [examMeta, setExamMeta] = useState({});
  const [examReady, setExamReady] = useState(false);
  const cloudSync = useRef(null);
  const mockQueue=useRef(Promise.resolve());
  const mockVersion=useRef(0);
  const submitting = useRef(false);
  const pendingSyncTimer = useRef(null);
  const [syncStatus,setSyncStatus]=useState('');
  const [questions, setQuestions] = useState([]);
  const [current, setCurrent] = useState(0);
  const [review, setReview] = useState({});
  const [fiftyFiftyUsed, setFiftyFiftyUsed] = useState({});
  const [timeLeft, setTimeLeft] = useState(Infinity);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const navigatorToggleRef = useRef(null);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  const [showTimeWarning, setShowTimeWarning] = useState(false);
  const [timeWarningDismissed, setTimeWarningDismissed] = useState(false);
  const [showHalfTimeWarning, setShowHalfTimeWarning] = useState(false);
  const [halfTimeWarningDismissed, setHalfTimeWarningDismissed] = useState(false);
  const [showQuarterTimeWarning, setShowQuarterTimeWarning] = useState(false);
  const [quarterTimeWarningDismissed, setQuarterTimeWarningDismissed] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [tabLeaveWarnings, setTabLeaveWarnings] = useState(0);
  const [showTabLeaveWarning, setShowTabLeaveWarning] = useState(false);

  useEffect(() => {
    const loadExamData = async () => {
      const quizData = await dataManager.getExamData('finalQuiz');
      if (!quizData || quizData.length === 0) {
        alert('❌ No quiz data found! Redirecting to upload page.');
        navigate('/');
        return;
      }

      const [
        practiceMode,
        enableDrawing,
        retryMode,
        quizTime,
        darkMode,
        boldMode,
        savedState,
        savedMeta
      ] = await Promise.all([
        dataManager.getUserSetting('practiceMode', false),
        dataManager.getUserSetting('enableDrawing', true),
        dataManager.getUserSetting('retryMode', false),
        dataManager.getUserSetting('quizTime', 60),
        dataManager.getUserSetting('darkMode', false),
        dataManager.getUserSetting('boldMode', false),
        dataManager.getExamData('examState'),
        dataManager.getExamData('examMeta')
      ]);

      // Use saved state or create new

      setQuestions(quizData);
      setPracticeMode(practiceMode);
      setEnableDrawing(enableDrawing);
      setRetryMode(retryMode);
      setQuizTime(quizTime);
      setIsDarkMode(darkMode);
      setIsBoldMode(boldMode);

      if (savedState) {
        const restoredIndex = savedState.current ?? savedState.currentQuestionIndex ?? 0;
        setCurrent(Math.max(0, Math.min(quizData.length - 1, Number.isInteger(restoredIndex) ? restoredIndex : 0)));
        setCurrentQuestionIndex(restoredIndex);
        setReview(savedState.review || savedState.reviewMarks || {});
        setFiftyFiftyUsed(savedState.fiftyFiftyUsed || {});
        setAnswers(savedState.answers || {});
        setReviewMarks(savedState.reviewMarks || {});
        // Restore other state variables from savedState as necessary
      }
      const startedAt = Number(savedMeta?.startedAt);
      const restoredMeta = Number.isFinite(startedAt) && startedAt > 0
        ? { ...savedMeta, startedAt }
        : { ...savedMeta, startedAt: Date.now() };
      await dataManager.setExamData('examMeta', restoredMeta);
      if (restoredMeta.studentAttemptId && studentToken() && restoredMeta.studentSession === await sessionFingerprint()) {
        cloudSync.current=createProgressSync(restoredMeta.studentAttemptId,quizData.map(q=>q.questionId),restoredMeta.studentVersion||0,quizData.map(q=>q.originalOptionIndices??q.options.map((_,i)=>i)));
      }
      mockVersion.current=restoredMeta.mock?.serverVersion||0;
      setExamMeta(restoredMeta);
      setExamReady(true);

      // Load images after questions are loaded
      await loadMissingImages();
    };

    loadExamData();
  }, [navigate]);

  // Function to load missing images from IndexedDB jsonImages store
  const loadMissingImages = async () => {
    try {
      const missingImages = document.querySelectorAll('img[data-missing-image]');
      if (missingImages.length === 0) return;

      console.log(`Found ${missingImages.length} missing images, attempting to load from IndexedDB...`);

      // Try common JSON file names
      const possibleJsonNames = ['Image_Demo', 'KaTeX Demo', 'Art and Culture jk'];
      
      for (const img of missingImages) {
        const imageName = img.getAttribute('data-missing-image');
        let imageData = null;

        for (const jsonName of possibleJsonNames) {
          try {
            imageData = await dataManager.getImageFromJSONImagesStore(jsonName, imageName);
            if (imageData) {
              console.log(`✅ Found missing image ${imageName} in ${jsonName}`);
              img.src = imageData;
              img.removeAttribute('data-missing-image');
              break;
            }
          } catch (error) {
            // Continue to next JSON file
          }
        }

        if (!imageData) {
          console.warn(`❌ Could not find image ${imageName} in any JSON file`);
        }
      }
    } catch (error) {
      console.error('Error loading missing images:', error);
    }
  };

  useEffect(() => {
    const saveExamState = async () => {
      try {
        await dataManager.setExamData('examState', {
          currentQuestionIndex,
          answers,
          reviewMarks,
          //timeRemaining,
          //isSubmitted,
          //questionsVisited,
          //startTime: Date.now() - (initialTime * 60 * 1000 - timeRemaining * 1000)
        });

        await dataManager.setExamData('examMeta', {
          //totalQuestions: questions.length,
          practiceMode,
          enableDrawing,
          retryMode
        });
      } catch (error) {
        console.error('Error saving exam state:', error);
      }
    };

    //saveExamState();
  }, [currentQuestionIndex, answers, reviewMarks, practiceMode, enableDrawing, retryMode]);

  const validQuizTime = Math.max(1, Number(quizTime || 60));
  const EXAM_DURATION = practiceMode ? Infinity : validQuizTime * 60;

  const mathConfig = { loader: { load: ['input/tex', 'output/chtml'] } };
  const hasMath = (text = '') => /\\\(|\\\[|\\begin|\\frac|\\sqrt/.test(text);



  // Calculate time left based on loaded data
  useEffect(() => {
    if (practiceMode) {
      setTimeLeft(Infinity);
      return;
    }

    const EXAM_DURATION = validQuizTime * 60;

    if (!EXAM_DURATION || EXAM_DURATION <= 0) {
      console.warn("Invalid EXAM_DURATION, using 60 minutes as fallback");
      setTimeLeft(3600);
      return;
    }

    const calculatedTimeLeft = examMeta.startedAt
      ? Math.max(0, EXAM_DURATION - Math.floor((Date.now() - examMeta.startedAt) / 1000))
      : EXAM_DURATION;

    setTimeLeft(calculatedTimeLeft);
  }, [examMeta, practiceMode, validQuizTime]);

  // Generate sections with proper numbering and grouping - memoized for performance
  const sections = useMemo(() => {
    // First, group questions by section maintaining order
    const sectionGroups = {};
    const sectionOrder = [];

    questions.forEach((question, index) => {
      const sectionName = question.section || 'General';
      if (!sectionGroups[sectionName]) {
        sectionGroups[sectionName] = [];
        sectionOrder.push(sectionName);
      }
      sectionGroups[sectionName].push({ ...question, originalIndex: index });
    });

    // Create sections with continuous numbering in correct order
    const sectionsArray = [];
    let globalQuestionIndex = 0;

    sectionOrder.forEach(sectionName => {
      const sectionQuestions = sectionGroups[sectionName];
      const questionIndices = [];

      for (let i = 0; i < sectionQuestions.length; i++) {
        questionIndices.push(globalQuestionIndex);
        globalQuestionIndex++;
      }

      sectionsArray.push({
        name: sectionName,
        startIndex: questionIndices[0],
        endIndex: questionIndices[questionIndices.length - 1],
        questions: questionIndices,
        totalQuestions: sectionQuestions.length
      });
    });

    return sectionsArray;
  }, [questions]);

  // Get current section - using proper indexing for boundaries - memoized
  const getCurrentSection = useCallback(() => {
    return sections.find(section => {
      return current >= section.startIndex && current <= section.endIndex;
    }) || sections[0];
  }, [current, sections]);

  // Jump to section's first question - memoized
  const jumpToSection = useCallback((sectionIndex) => {
    const section = sections[sectionIndex];
    if (section && section.questions.length > 0) {
      setCurrent(section.questions[0]);
    }
  }, [sections]);

  // Make functions available globally for QuestionViewer
  useEffect(() => {
    window.sections = sections;
    window.getCurrentSection = getCurrentSection;
    window.jumpToSection = jumpToSection;
  }, [current, sections]);

  const goNext = useCallback(() => {
    if (current >= questions.length - 1) {
      setShowSubmitModal(true);
    } else {
      const newIndex = current + 1;
      setCurrent(newIndex);
      window.currentQuestionIndex = newIndex;
      const event = new CustomEvent('questionChanged', { 
        detail: { questionIndex: newIndex } 
      });
      window.dispatchEvent(event);
    }
  }, [current, questions.length]);

  const goPrev = useCallback(() => {
    if (current === 0) {
      setShowSubmitModal(true);
    } else {
      const newIndex = current - 1;
      setCurrent(newIndex);
      window.currentQuestionIndex = newIndex;
      const event = new CustomEvent('questionChanged', { 
        detail: { questionIndex: newIndex } 
      });
      window.dispatchEvent(event);
    }
  }, [current]);

  useEffect(() => {
    window.currentQuestionIndex = current;
    const event = new CustomEvent('questionChanged', { 
      detail: { questionIndex: current } 
    });
    window.dispatchEvent(event);

    const handleDrawingNavigation = (event) => {
      const direction = event.detail.direction;
      if (direction === 'next') {
        goNext();
      } else if (direction === 'prev') {
        goPrev();
      }
    };

    window.addEventListener('navigateQuestion', handleDrawingNavigation);

    if (isDarkMode) {
      document.documentElement.classList.add('dark-mode');
      document.body.classList.add('dark-mode');
    } else {
      document.documentElement.classList.remove('dark-mode');
      document.body.classList.remove('dark-mode');
    }

    if (isBoldMode) {
      document.documentElement.classList.add('bold-mode');
      document.body.classList.add('bold-mode');
    } else {
      document.documentElement.classList.remove('bold-mode');
      document.body.classList.remove('bold-mode');
    }

    return () => {
      window.removeEventListener('navigateQuestion', handleDrawingNavigation);
    };
  }, [isDarkMode, isBoldMode, current, examMeta.startedAt, goNext, goPrev]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!examReady || practiceMode || !examMeta.startedAt) return;
    const deadline = examMeta.startedAt + EXAM_DURATION * 1000;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining === 0) setShowSubmitModal(true);
      return remaining;
    };
    if (tick() === 0) return;
    const id = setInterval(() => {
      if (tick() === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [examReady, practiceMode, examMeta.startedAt, EXAM_DURATION]);

  useEffect(() => {
    const saveExamState = async () => {
      try {
        await dataManager.setExamData('examState', { answers, review, current, fiftyFiftyUsed });
      } catch (error) {
        console.error('Error saving exam state:', error);
      }
    };

    if (examReady) {
      saveExamState();
    }
  }, [answers, review, current, fiftyFiftyUsed, examReady]);

  useEffect(()=>{
    if(!examReady||!practiceMode||!cloudSync.current||submitting.current)return;
    const sync=cloudSync.current;
    let active=true,running=false,retry=null,delay=2000;
    const save=async()=>{
      if(!active||running||submitting.current)return;
      // Persist snapshot through sync service even when offline.
      running=true;
      setSyncStatus('Saving');
      try{
        const progress=await sync.save(questions.map((_,i)=>Number.isInteger(answers[i])?answers[i]:null),current,questions.map((_,i)=>!!review[i]),questions.map((_,i)=>!!fiftyFiftyUsed[i]),questions.map((_,i)=>Array.isArray(fiftyFiftyUsed[i])?fiftyFiftyUsed[i]:null));
        const meta=await dataManager.getExamData('examMeta');
        if(meta?.studentAttemptId===progress.attemptId&&(meta.studentVersion||0)<progress.version)await dataManager.setExamData('examMeta',{...meta,studentVersion:progress.version});
        if(active)setSyncStatus('Saved');
      }catch(error){
        if(!active)return;
        if(error.status===409||error.message==="Reload saved progress before syncing"){setSyncStatus('Conflict — local progress retained');return;}
        if(error.status&&error.status<500&&error.status!==429){setSyncStatus('Sync blocked — local progress retained');return;}
        if(error.message==="Student session changed"){setSyncStatus('Session changed — local progress retained');return;}
        setSyncStatus('Not synced — retry pending');
        retry=setTimeout(save,delay);delay=Math.min(delay*2,60000);
      }finally{running=false;}
    };
    const online=()=>{clearTimeout(retry);save();};
    const offline=()=>setSyncStatus('Offline — local progress');
    const timer=setTimeout(save,700);
    pendingSyncTimer.current=timer;
    window.addEventListener('online',online);
    window.addEventListener('offline',offline);
    return ()=>{active=false;clearTimeout(timer);clearTimeout(retry);window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
  },[examReady,practiceMode,questions,answers,current,review,fiftyFiftyUsed]);

  // Tab visibility detection for warnings (only in exam mode)
  useEffect(() => {
    if (practiceMode || examMeta.mock) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Tab is hidden/switched - increment warning count
        setTabLeaveWarnings(prev => {
          const newCount = prev + 1;

          if (newCount >= 3) {
            // The submission effect below uses the normal account submission flow.
          } else {
            // Show warning popup
            setShowTabLeaveWarning(true);
          }

          return newCount;
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [practiceMode, answers, review, navigate, examMeta.mock]);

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

  // Show time warnings at different intervals
  useEffect(() => {
    if (practiceMode) return;

    // Half time warning (50% time remaining)
    const halfTime = Math.floor(EXAM_DURATION / 2);
    if (timeLeft <= halfTime && timeLeft > halfTime - 5 && !halfTimeWarningDismissed) {
      setShowHalfTimeWarning(true);
    }

    // Quarter time warning (25% time remaining) 
    const quarterTime = Math.floor(EXAM_DURATION / 4);
    if (timeLeft <= quarterTime && timeLeft > quarterTime - 5 && !quarterTimeWarningDismissed) {
      setShowQuarterTimeWarning(true);
    }

    // 5 minutes left warning (critical)
    if (timeLeft <= 300 && timeLeft > 0 && !timeWarningDismissed) {
      setShowTimeWarning(true);
    }
  }, [timeLeft, practiceMode, timeWarningDismissed, halfTimeWarningDismissed, quarterTimeWarningDismissed, EXAM_DURATION]);

  const handleOption = useCallback(idx => {
    if(examMeta.mock&&(submitting.current||!mockQuestionAllowed()||Date.now()>=examMeta.startedAt+examMeta.mock.duration*60000))return;
    setAnswers(a => {
      // Clicking the selected option again clears only this answer.
      if (idx === undefined || a[current] === idx) {
        const newAnswers = { ...a };
        delete newAnswers[current];
        return newAnswers;
      }
      return { ...a, [current]: idx };
    });
  }, [current,examMeta]);

  const toggleReview = useCallback(() => {if(examMeta.mock&&(!examMeta.mock.review||submitting.current||!mockQuestionAllowed()||Date.now()>=examMeta.startedAt+examMeta.mock.duration*60000))return;setReview(r=>({...r,[current]:!r[current]}));}, [current,examMeta]);

  const handleNext = useCallback(() => {
    if (current === questions.length - 1) {
      setShowSubmitModal(true);
    } else {
      setCurrent(current + 1);
    }
  }, [current, questions.length]);

  const activeMockWindow=()=>examMeta.mock?.windows?.find(w=>Date.now()-examMeta.startedAt>=w.from*60000&&Date.now()-examMeta.startedAt<w.to*60000);
  const mockQuestionAllowed=()=>!examMeta.mock?.windows||(activeMockWindow()&&current>=activeMockWindow().start&&current<activeMockWindow().end);
  const syncMock=(submit=false)=>{
    const mock=examMeta.mock,owner=studentToken();
    if(!mock)return Promise.resolve(null);
    const payload={attemptId:mock.attemptId,answers:questions.map((_,i)=>Number.isInteger(answers[i])?answers[i]:null),reviewFlags:questions.map((_,i)=>!!review[i]),currentIndex:current,submit};
    const job=mockQueue.current.then(async()=>{
      if(!owner||mock.session!==await sessionFingerprint(owner)||studentToken()!==owner)throw new Error("Student session changed");
      const result=await studyRequest("mock-progress",{...payload,version:mockVersion.current},owner);
      if(result.progress){
        mockVersion.current=result.progress.version;
        const saved=await dataManager.getExamData("examMeta");
        if(saved?.mock?.attemptId===mock.attemptId)await dataManager.setExamData("examMeta",{...saved,mock:{...saved.mock,serverVersion:mockVersion.current}});
      }
      if(result.record){
        await dataManager.setExamResults("mockCloud:"+mock.attemptId,result.record);
      }
      return result;
    });
    mockQueue.current=job.catch(()=>{});
    return job;
  };
  useEffect(()=>{
    if(!examReady||!examMeta.mock||submitting.current)return;
    let active=true;
    const save=()=>{if(!active||submitting.current)return;syncMock().then(r=>{if(active)setSyncStatus(r?.record?"Cloud submitted":"Mock progress saved");}).catch(()=>{if(active)setSyncStatus("Mock not synced — server deadline still applies");});};
    const t=setTimeout(save,200);
    window.addEventListener("online",save);
    return()=>{active=false;clearTimeout(t);window.removeEventListener("online",save);};
  },[examReady,examMeta,questions,answers,review,current]);
  useEffect(()=>{
    if(!examReady||!examMeta.mock?.windows||timeLeft===0)return;
    const w=activeMockWindow();
    if(w&&(current<w.start||current>=w.end))setCurrent(w.start);
  },[examReady,examMeta,current,timeLeft]);

  const finalizeStudentPractice = async () => {
    if(examMeta.mock){const result=await syncMock(true);if(!result?.record)throw new Error("Mock submission not confirmed");return;}
    if(!examMeta.studentAttemptId)return;
     if(!cloudSync.current)throw new Error("Student session changed");
    const owner=studentToken();
    if(!owner || examMeta.studentSession!==await sessionFingerprint(owner))throw new Error("Student session changed");
    clearTimeout(pendingSyncTimer.current);
    const snapshot={questionIds:questions.map(q=>q.questionId),answers:questions.map((_,i)=>Number.isInteger(answers[i])?answers[i]:null),currentIndex:current,optionOrders:questions.map(q=>q.originalOptionIndices??q.options.map((_,i)=>i)),reviewFlags:questions.map((_,i)=>!!review[i]),fiftyFiftyFlags:questions.map((_,i)=>!!fiftyFiftyUsed[i]),hiddenOptions:questions.map((_,i)=>Array.isArray(fiftyFiftyUsed[i])?fiftyFiftyUsed[i]:null),version:(await dataManager.getExamData("examMeta"))?.studentVersion||0};
    await queuePracticeSubmission(examMeta.studentAttemptId,snapshot,owner);
    if(practiceMode)await cloudSync.current.save(snapshot.answers,current,snapshot.reviewFlags,snapshot.fiftyFiftyFlags,snapshot.hiddenOptions);
     await retryPracticeSubmission(examMeta.studentAttemptId,owner);
  };

  const handleSubmit = useCallback(async (auto = false) => {
    if (!auto) {
      setShowSubmitModal(true);
      return;
    }

    if(submitting.current)return;
    submitting.current=true;
    try {
      await dataManager.setExamResults('examAnswers', answers);
      await dataManager.setExamResults('reviewMarks', review);
      try { await finalizeStudentPractice(); }
      catch { window.alert("Local result saved. Cloud history could not be confirmed."); }
      navigate('/result');
    } catch (error) {
      console.error('Error saving exam results:', error);
      navigate('/result');
    }
  }, [answers, review, navigate, questions, current, practiceMode, examMeta,fiftyFiftyUsed]);

  useEffect(()=>{if(examReady&&examMeta.mock&&timeLeft===0&&!submitting.current)handleSubmit(true);},[examReady,examMeta.mock,timeLeft,handleSubmit]);
  useEffect(()=>{if(examReady&&!practiceMode&&!examMeta.mock&&tabLeaveWarnings>=3&&!submitting.current)handleSubmit(true);},[examReady,practiceMode,examMeta.mock,tabLeaveWarnings,handleSubmit]);

  const handleClear = useCallback(() => {
    if(examMeta.mock&&(submitting.current||!mockQuestionAllowed()||Date.now()>=examMeta.startedAt+examMeta.mock.duration*60000))return;
    setAnswers(a => { const c = { ...a }; delete c[current]; return c; });
    setReview(r => { const c = { ...r }; delete c[current]; return c; });
    // Don't clear fiftyFiftyUsed - it should remain used even after clearing response
    // Clear other question states (show answer) but keep 50/50 state
    if (window.clearQuestionStates) {
      window.clearQuestionStates();
    }
  }, [current,examMeta]);

  useEffect(() => {
    const handler = (e) => {
      // Don't trigger shortcuts if user is typing in an input field, textarea, or contenteditable element
      const activeElement = document.activeElement;
      const isTyping = activeElement && (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.contentEditable === 'true' ||
        activeElement.isContentEditable
      );

      if (isTyping) return;

      if (e.key >= '1' && e.key <= '4') {
        const optionIndex = Number(e.key) - 1;
        const hiddenOptions = fiftyFiftyUsed[current] || [];
        // Only allow selection if option is not hidden by 50/50
        if (!hiddenOptions.includes(optionIndex)) {
          handleOption(optionIndex);
        }
      }
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key.toLowerCase() === 'r') toggleReview();
      if (e.key.toLowerCase() === 'c') handleClear();
      if (e.key.toLowerCase() === 'q') setIsSidebarOpen(prev => !prev);
      if (e.key.toLowerCase() === 'm') toggleDarkMode();
      if (e.key.toLowerCase() === 'b') toggleBoldMode();
      if (e.key.toLowerCase() === 'h' && practiceMode) {
        // Toggle show answer in practice mode
        if (window.toggleShowAnswer) {
          window.toggleShowAnswer();
        }
      }
      if (e.key.toLowerCase() === 's') {
        // Save & Next
        handleNext();
      }
      if (e.key === 'Enter') {
        // Submit Test
        handleSubmit(false);
      }
      if (e.key === '5' && !practiceMode && !examMeta.mock) {
        // Activate 50/50 lifeline in exam mode
        if (window.triggerFiftyFifty) {
          window.triggerFiftyFifty();
        }
      }
      if (e.key.toLowerCase() === 'd' && enableDrawing) {
        // Toggle drawing overlay if drawing is enabled
        const drawingOverlay = document.querySelector('.drawing-toggle button');
        if (drawingOverlay) {
          drawingOverlay.click();
        }
      }
      if (e.key.toLowerCase() === 'f') {
        // Toggle fullscreen
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [current, questions.length, toggleDarkMode, toggleBoldMode, handleClear, enableDrawing, toggleFullscreen, goNext, goPrev, fiftyFiftyUsed, handleOption, practiceMode, toggleReview, handleNext, handleSubmit]);

  // Memoize image injection for performance
  const [imageMap, setImageMap] = useState({});

  useEffect(() => {
    const loadImageMap = async () => {
      try {
        const mapResult = await dataManager.getFileImageMap();
        console.log('Loaded fileImageMap from IndexedDB:', mapResult);
        
        const flatMap = {};
        
        // Handle the fileImageMap structure properly
        Object.entries(mapResult).forEach(([fileName, images]) => {
          if (images && Array.isArray(images)) {
            images.forEach(({ name, data }) => {
              if (name && data) {
                flatMap[name] = data;
                // Also add with common extensions for fallback
                flatMap[`${name}.png`] = data;
                flatMap[`${name}.jpg`] = data;
                flatMap[`${name}.jpeg`] = data;
              }
            });
          }
        });
        
        console.log('Processed image map for injection:', Object.keys(flatMap));
        setImageMap(flatMap);
      } catch (error) {
        console.error('Error loading image map:', error);
      }
    };

    loadImageMap();
  }, []);

  const injectImageSources = useCallback((html) => {
    if (!html || typeof html !== 'string') return html;
    
    return html.replace(/<img\s+[^>]*id=['"]([^'"]+)['"][^>]*>/g, (match, id) => {
      // Try different variations of the image name
      let src = imageMap[id] || 
                imageMap[id.replace(/\.(png|jpg|jpeg)$/i, '')] ||
                imageMap[`${id}.png`] ||
                imageMap[`${id}.jpg`] ||
                imageMap[`${id}.jpeg`] ||
                '';
      
      if (src) {
        console.log(`✅ Found image for ID: ${id}`);
        return `<img id="${id}" src="${src}" alt="${id}" style="max-width: 100%; height: auto;" />`;
      } else {
        console.warn(`❌ No image found for ID: ${id}`);
        // Try to fetch from IndexedDB as fallback
        return `<img id="${id}" src="" alt="${id}" data-missing-image="${id}" style="max-width: 100%; height: auto; border: 1px dashed #ccc;" />`;
      }
    });
  }, [imageMap]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: goNext,
    onSwipedRight: goPrev,
    trackTouch: true,
    preventScrollOnSwipe: true,
  });

  const q = questions[current] || {};

  const formatTime = useCallback(s => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;

    // Show hours only if there are hours
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
    // Show minutes only if there are minutes or if more than 59 seconds
    else if (m > 0 || s >= 60) {
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
    // Show only seconds if less than 1 minute
    else {
      return `${String(sec).padStart(2, '0')}s`;
    }
  }, []);

  const getTimerColorClass = useCallback(() => {
    if (practiceMode || timeLeft === Infinity) return '';

    const totalTime = EXAM_DURATION;
    const quarterTime = totalTime * 0.25;
    const tenMinutes = 600; // 10 minutes in seconds
    const fiveMinutes = 300; // 5 minutes in seconds

    if (timeLeft <= fiveMinutes) {
      return 'timer-critical';
    } else if (timeLeft <= tenMinutes || timeLeft <= quarterTime) {
      return 'timer-warning';
    } else {
      return 'timer-normal';
    }
  }, [timeLeft, practiceMode, EXAM_DURATION]);

  const confirmSubmit = useCallback(async () => {
    if(submitting.current)return;
    submitting.current=true;
    setShowSubmitModal(false);

    try {
      await dataManager.setExamResults('examAnswers', answers);
      await dataManager.setExamResults('reviewMarks', review);
      try { await finalizeStudentPractice(); }
      catch { window.alert("Local result saved. Cloud history could not be confirmed."); }
      navigate('/result');
    } catch (error) {
      console.error('Error saving exam results:', error);
      navigate('/result');
    }
  }, [answers, review, navigate, questions, current, practiceMode, examMeta,fiftyFiftyUsed]);

  const cancelSubmit = useCallback(() => {
    setShowSubmitModal(false);
    // Ensure we stay on the current question after cancelling
    // No need to change current state, just close modal
  }, []);

  const closeTimeWarning = useCallback(() => {
    setShowTimeWarning(false); // Hide the warning
    setTimeWarningDismissed(true); // Mark as dismissed so it won't show again
  }, []);

  const closeHalfTimeWarning = useCallback(() => {
    setShowHalfTimeWarning(false);
    setHalfTimeWarningDismissed(true);
  }, []);

  const closeQuarterTimeWarning = useCallback(() => {
    setShowQuarterTimeWarning(false);
    setQuarterTimeWarningDismissed(true);
  }, []);

  const closeTabLeaveWarning = useCallback(() => {
    setShowTabLeaveWarning(false);
  }, []);

  useEffect(() => {
    const loadStoredData = async () => {
      try {
        // Ensure IndexedDB-only operations
        await dataManager.enforceIndexedDBOnly();

        const [
          storedQuizData,
          storedQuizTime,
          storedPracticeMode,
          storedDrawing,
          storedDarkMode,
          storedBoldMode,
          storedFullscreen
        ] = await Promise.all([
          dataManager.getExamData('finalQuiz'),
          dataManager.getUserSetting('quizTime', 60),
          dataManager.getUserSetting('practiceMode', false),
          dataManager.getUserSetting('enableDrawing', true),
          dataManager.getUserSetting('darkMode', false),
          dataManager.getUserSetting('boldMode', false),
          dataManager.getUserSetting('isFullscreen', false)
        ]);

        // Update your component's state with the loaded data
        if (storedQuizData) {
          setQuestions(storedQuizData);
        }
        if (storedQuizTime !== undefined) {
          setQuizTime(storedQuizTime);
        }
        if (storedPracticeMode !== undefined) {
          setPracticeMode(storedPracticeMode);
        }
        if (storedDrawing !== undefined) {
          setEnableDrawing(storedDrawing);
        }
        if (storedDarkMode !== undefined) {
          setIsDarkMode(storedDarkMode);
          if (storedDarkMode) {
            document.documentElement.classList.add('dark-mode');
            document.body.classList.add('dark-mode');
          } else {
            document.documentElement.classList.remove('dark-mode');
            document.body.classList.remove('dark-mode');
          }
        }
        if (storedBoldMode !== undefined) {
          setIsBoldMode(storedBoldMode);
          if (storedBoldMode) {
            document.documentElement.classList.add('bold-mode');
            document.body.classList.add('bold-mode');
          } else {
            document.documentElement.classList.remove('bold-mode');
            document.body.classList.remove('bold-mode');
          }
        }
        if (storedFullscreen !== undefined) {
          setIsFullscreen(storedFullscreen);
        }
      } catch (error) {
        console.error('Error loading data from IndexedDB:', error);
      }
    };

    loadStoredData();
  }, []);

  // Load missing images after component updates
  useEffect(() => {
    const timer = setTimeout(() => {
      loadMissingImages();
    }, 500); // Small delay to ensure DOM is updated

    return () => clearTimeout(timer);
  }, [current, imageMap]); // Re-run when question changes or imageMap updates

  if (!questions.length || !sections.length) return <div className="exam-ui">Loading exam…</div>;

  return (
    <>
      <div className={`exam-ui ${isFullscreen ? 'fullscreen' : ''} ${isDarkMode ? 'dark-mode' : ''}`}>

          <div className="exam-ui">
            <header className="exam-header">
              <div className="page-title">
                <span className="title-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7C9 4 5 4 2 5v15c4-1 7-1 10 2 3-3 6-3 10-2V5c-3-1-7-1-10 2Zm0 0v15"/></svg>
                </span>
                <span className="title-text">{practiceMode ? 'Practice' : 'Exam'}</span>
              </div>
              <div className="header-controls">
                <div className={`timer-box ${getTimerColorClass()}`} title={practiceMode ? 'Unlimited practice time' : 'Time remaining'}>
                  <svg className="exam-timer-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 2h4M12 14l3-3M19 5l2 2"/><circle cx="12" cy="14" r="8"/></svg>
                  {examMeta.mock?.windows&&activeMockWindow()&&<small>Section: {Math.max(0,Math.ceil((examMeta.startedAt+activeMockWindow().to*60000-Date.now())/1000))}s · </small>}
                  <span className="exam-timer-value">{practiceMode ? '∞' : formatTime(timeLeft)}</span>
                </div>
                <button type="button" className="theme-toggle-btn" onClick={toggleDarkMode} title="Toggle Dark Mode" aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {isDarkMode ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></> : <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/>}
                  </svg>
                </button>
                <button type="button" className={`bold-toggle-btn ${isBoldMode ? 'active' : ''}`} onClick={toggleBoldMode} title="Toggle Bold Mode" aria-label="Toggle bold mode" aria-pressed={isBoldMode}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 12h8a4 4 0 0 1 0 8H6V4h7a4 4 0 0 1 0 8"/></svg>
                </button>
                <button type="button" className="toggle-btn" ref={navigatorToggleRef} onClick={() => setIsSidebarOpen(o => !o)} title={isSidebarOpen ? 'Close question navigator' : 'Open question navigator'} aria-label={isSidebarOpen ? 'Close question navigator' : 'Open question navigator'} aria-expanded={isSidebarOpen}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="2"/>
                    {isMobile ? <><path d="M3 15h18"/><path d={isSidebarOpen ? 'm9 7 3 3 3-3' : 'm9 10 3-3 3 3'}/></> : <><path d="M15 3v18"/><path d={isSidebarOpen ? 'm7 9 3 3-3 3' : 'm10 9-3 3 3 3'}/></>}
                  </svg>
                </button>
              </div>
            </header>

            {!practiceMode && showHalfTimeWarning && (
              <div className="time-warning half-time-warning" role="alert">
                <span className="exam-alert-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
                <div className="exam-alert-copy"><strong>Half Time Reached</strong><span>You have {formatTime(timeLeft)} remaining.</span></div>
                <button type="button" className="close-btn" aria-label="Dismiss warning" onClick={closeHalfTimeWarning}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
              </div>
            )}

            {!practiceMode && showQuarterTimeWarning && (
              <div className="time-warning quarter-time-warning" role="alert">
                <span className="exam-alert-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m13 2-9 12h7l-1 8 10-12h-7z"/></svg></span>
                <div className="exam-alert-copy"><strong>Quarter Time Left</strong><span>Only {formatTime(timeLeft)} remaining. Speed up!</span></div>
                <button type="button" className="close-btn" aria-label="Dismiss warning" onClick={closeQuarterTimeWarning}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
              </div>
            )}

            {!practiceMode && showTimeWarning && timeLeft <= 300 && timeLeft > 0 && (
              <div className="time-warning critical-time-warning" role="alert">
                <span className="exam-alert-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 4.5 2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.5a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg></span>
                <div className="exam-alert-copy"><strong>Critical — 5 Minutes Left</strong><span>Please finish up immediately!</span></div>
                <button type="button" className="close-btn" aria-label="Dismiss warning" onClick={closeTimeWarning}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
              </div>
            )}

            {!practiceMode && showTabLeaveWarning && (
              <div className="time-warning tab-leave-warning" role="alert">
                <span className="exam-alert-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 4.5 2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.5a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg></span>
                <div className="exam-alert-copy"><strong>Warning #{tabLeaveWarnings}</strong><span>Don't leave this tab during exam! {tabLeaveWarnings >= 2 && " Next leave will auto-submit your exam!"}</span></div>
                <button type="button" className="close-btn" aria-label="Dismiss warning" onClick={closeTabLeaveWarning}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
              </div>
            )}

            <div className="exam-main-layout">
              <div className="exam-left">
                {syncStatus&&<small role="status">{syncStatus}</small>}
                <QuestionViewer
                  question={q}
                  bookmarkControl={<StudentBookmark questionId={q.questionId} iconOnly />}
                  currentIndex={current}
                  answer={answers[current]}
                  reviewMarked={review[current]}
                  onOptionClick={handleOption}
                  onToggleReview={toggleReview}
                  injectImageSources={injectImageSources}
                  hasMath={hasMath}
                  isDarkMode={isDarkMode}
                  isBoldMode={isBoldMode}
                  swipeHandlers={swipeHandlers}
                  practiceMode={practiceMode}
                  mockMode={!!examMeta.mock}
                  allowReview={!examMeta.mock||examMeta.mock.review}
                  onClear={handleClear}
                  fiftyFiftyUsed={fiftyFiftyUsed[current]}
                  onFiftyFiftyUse={(hiddenOptions) => setFiftyFiftyUsed(prev => ({ ...prev, [current]: hiddenOptions }))}
                />
              </div>

              <div className={`exam-right ${isSidebarOpen ? 'open' : 'closed'}`} inert={!isSidebarOpen} aria-hidden={!isSidebarOpen}>
                <div className="exam-navigator-close-row">
                  <button type="button" className="exam-navigator-close-circle" aria-label="Close question navigator" title="Close question navigator" onClick={() => {
                    setIsSidebarOpen(false);
                    navigatorToggleRef.current?.focus({ preventScroll: true });
                  }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                  </button>
                </div>
                <QuestionNavigator
                  totalQuestions={questions.length}
                  current={current}
                  answers={answers}
                  review={review}
                  onJump={(i) => {
                    setCurrent(i);
                    // Notify DrawingOverlay about question change
                    window.currentQuestionIndex = i;
                    const event = new CustomEvent('questionChanged', { 
                      detail: { questionIndex: i } 
                    });
                    window.dispatchEvent(event);
                  }}
                />
              </div>
            </div>

            <footer className="exam-footer">
              <div className="footer-left">
                <button type="button" className="clear-response" onClick={handleClear}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8L13.9 2.7a2 2 0 0 1 2.8 0l4.6 4.6a2 2 0 0 1 0 2.8L10.4 21H7Zm-1-10 8 8M10 21h12"/></svg><span>Clear Response</span></button>
                <button type="button" onClick={handleNext} className="primary"><span>Save &amp; Next</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg></button>
              </div>
              <div className="footer-right">
                <button type="button" onClick={() => handleSubmit(false)} className="submit">
                  <span className="exam-submit-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></span>
                  <span className="exam-submit-label">Submit Exam</span>
                  <svg className="exam-submit-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                </button>
              </div>
            </footer>
          </div>

        {enableDrawing && <DrawingOverlay />}
        <div className="fullscreen-btn-container">
          <button className="fullscreen-btn" onClick={toggleFullscreen} title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}>
            <span className="fullscreen-icon">{isFullscreen ? "⤲" : "⛶"}</span>
          </button>
        </div>

        {/* Custom Submit Confirmation Modal */}
        {showSubmitModal && (
          <div className="submit-modal-overlay" onClick={timeLeft <= 0 ? undefined : cancelSubmit}>
            <div className={`submit-modal-content${timeLeft <= 0 ? " exam-time-ended" : ""}`} role="dialog" aria-modal="true" aria-labelledby="exam-submit-title" onClick={(e) => e.stopPropagation()}>
              <div className="submit-modal-header">
                <span className="exam-modal-icon">{timeLeft <= 0 ? (<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>) : (<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m8 14 3 3 5-6"/></svg>)}</span>
                <h3 id="exam-submit-title" className="submit-modal-title">
                  {timeLeft <= 0 ? "Time's Up!" : "Submit Exam?"}
                </h3>
              </div>
              <div className="submit-modal-body">
                <p>
                  {timeLeft <= 0 
                    ? "Your exam time has ended. Your responses have been saved and will be submitted." 
                    : "Do you want to submit your test? This action cannot be undone."
                  }
                </p>
              </div>
              <div className="submit-modal-footer">
                {timeLeft > 0 && (
                  <button className="submit-modal-btn cancel-btn" onClick={cancelSubmit}>
                    <span className="btn-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></span>
                    <span>Cancel</span>
                  </button>
                )}
                <button className="submit-modal-btn confirm-btn" onClick={confirmSubmit}>
                  <span className="btn-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg></span>
                  <span>{timeLeft <= 0 ? "View Results" : "Submit"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default ExamPage;