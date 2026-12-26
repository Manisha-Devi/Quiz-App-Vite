import React, { useCallback, useState } from 'react';
import { InlineMath, BlockMath } from 'react-katex';
import 'katex/dist/katex.min.css';

function QuestionCard({ question, index, userAnswer, reviewMarked, retryMode, retryAnswer, retryCompleted, onRetryAnswer, bookmarkControl = null }) {
  const [fiftyFiftyUsed, setFiftyFiftyUsed] = useState(false);
  const [hiddenOptions, setHiddenOptions] = useState([]);

  const renderMathAndHTML = useCallback((text) => {
    if (!text) return '';

    const parts = [];
    let currentText = String(text);
    let key = 0;

    // Process display math ($$...$$) first
    while (currentText.includes('$$')) {
      const startIndex = currentText.indexOf('$$');
      const endIndex = currentText.indexOf('$$', startIndex + 2);

      if (endIndex === -1) break;

      // Add text before math
      if (startIndex > 0) {
        const beforeText = currentText.substring(0, startIndex);
        if (beforeText.trim()) {
          parts.push(
            <span key={key++} dangerouslySetInnerHTML={{ __html: beforeText }} />
          );
        }
      }

      // Add math content
      const mathContent = currentText.substring(startIndex + 2, endIndex);
      try {
        parts.push(<BlockMath key={key++} math={mathContent} />);
      } catch (error) {
        parts.push(<span key={key++}>{`$$${mathContent}$$`}</span>);
      }

      // Continue with remaining text
      currentText = currentText.substring(endIndex + 2);
    }

    // Process inline math ($...$)
    while (currentText.includes('$')) {
      const startIndex = currentText.indexOf('$');
      const endIndex = currentText.indexOf('$', startIndex + 1);

      if (endIndex === -1) break;

      // Add text before math
      if (startIndex > 0) {
        const beforeText = currentText.substring(0, startIndex);
        if (beforeText.trim()) {
          parts.push(
            <span key={key++} dangerouslySetInnerHTML={{ __html: beforeText }} />
          );
        }
      }

      // Add math content
      const mathContent = currentText.substring(startIndex + 1, endIndex);
      try {
        parts.push(<InlineMath key={key++} math={mathContent} />);
      } catch (error) {
        parts.push(<span key={key++}>{`$${mathContent}$`}</span>);
      }

      // Continue with remaining text
      currentText = currentText.substring(endIndex + 1);
    }

    // Add any remaining text
    if (currentText.trim()) {
      parts.push(
        <span key={key++} dangerouslySetInnerHTML={{ __html: currentText }} />
      );
    }

    return parts.length > 0 ? parts : text;
  }, []);

  const getStatusInfo = () => {
    if (userAnswer === undefined) {
      return { status: 'skipped', label: 'Skipped', className: 'skipped' };
    }
    if (userAnswer === question.answer) {
      return { status: 'correct', label: 'Correct', className: 'correct' };
    }
    return { status: 'incorrect', label: 'Incorrect', className: 'incorrect' };
  };

  const getRetryStatus = () => {
    if (!retryMode) return null;

    const questionStatus = getStatusInfo().status;

    // Only show retry for incorrect and skipped questions
    if (questionStatus !== 'incorrect' && questionStatus !== 'skipped') {
      return null;
    }

    return { icon: '🔄', spinning: !retryCompleted };
  };

  const statusInfo = getStatusInfo();

  const getOptionClass = (optionIndex) => {
    const correctAnswer = question.answer;

    // Retry mode logic
    if (retryMode) {
      // For correct questions (showing explanation), show proper coloring
      if (getStatusInfo().status === 'correct') {
        if (optionIndex === correctAnswer) {
          return 'option correct-option';
        }
        if (optionIndex === userAnswer && optionIndex !== correctAnswer) {
          return 'option wrong-option';
        }
        return 'option';
      }

      // For incorrect/skipped questions
      if (retryAnswer === undefined) {
        // Before clicking any option in retry mode - show normal options
        return 'option';
      } else {
        // After clicking an option in retry mode - show comparison
        if (optionIndex === correctAnswer) {
          return 'option correct-option';
        }
        if (optionIndex === retryAnswer && optionIndex !== correctAnswer) {
          return 'option wrong-option';
        }
        if (optionIndex === userAnswer && optionIndex !== retryAnswer) {
          return 'option previous-answer';
        }
        return 'option';
      }
    }

    // Normal mode
    if (optionIndex === correctAnswer) {
      return 'option correct-option';
    }

    if (userAnswer !== undefined && optionIndex === userAnswer && optionIndex !== correctAnswer) {
      return 'option wrong-option';
    }

    return 'option';
  };

  const handleOptionClick = (optionIndex) => {
    if (retryMode && onRetryAnswer && !retryCompleted) {
      const questionStatus = getStatusInfo().status;
      // Only allow retry for incorrect and skipped questions
      if (questionStatus === 'incorrect' || questionStatus === 'skipped') {
        onRetryAnswer(index, optionIndex);
      }
    }
  };

  const handleFiftyFifty = () => {
    if (!fiftyFiftyUsed) {
      // Determine two incorrect options to hide
      let incorrectOptions = [];
      for (let i = 0; i < question.options.length; i++) {
        if (i !== question.answer) {
          incorrectOptions.push(i);
        }
      }

      // Shuffle incorrect options and pick the first two
      incorrectOptions = incorrectOptions.sort(() => Math.random() - 0.5);
      const optionsToHide = incorrectOptions.slice(0, 2);

      setHiddenOptions(optionsToHide);
      setFiftyFiftyUsed(true);
    }
  };


  const retryStatus = getRetryStatus();

  return (
    <div className="question-card">
      <div className="question-header">
        <div className="question-number">Q{index + 1}</div>
        <div className="status-badges">
          {bookmarkControl}
          {/* 50/50 Button */}
          {retryMode && retryStatus && !fiftyFiftyUsed && retryAnswer === undefined && (
            <button type="button" className="fifty-fifty-btn" onClick={handleFiftyFifty} title="50/50 Lifeline">
              50/50
            </button>
          )}
          {retryMode && retryStatus && fiftyFiftyUsed && (
            <div className="fifty-fifty-used">
              ✓ 50/50
            </div>
          )}
          {/* Retry Badge - middle */}
          {retryStatus && (
            <div className={`retry-badge ${retryStatus.spinning ? 'spinning' : 'completed'}`}>
              <span className="retry-icon" aria-label={retryStatus.spinning ? "Retry available" : "Retry completed"}><svg className="result-retry-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M18 16a7 7 0 0 1-12 2l-2-6"/></svg></span>
            </div>
          )}
          {/* Status Badge - rightmost */}
          <div className={`status-badge ${statusInfo.className}`}>
            {statusInfo.status === 'correct' ? (<svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>) : statusInfo.status === 'incorrect' ? (<svg className="result-cross-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg>) : (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>)}
            <span>{statusInfo.label}</span>
          </div>
        </div>
      </div>

      {reviewMarked && (
        <div className="review-note">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/></svg><span>Marked for Review</span>
        </div>
      )}

      <div className="question-text">
        {renderMathAndHTML(question.question)}
      </div>

      

      <div className="options-grid">
        {question.options?.map((option, optionIndex) => {
          // Hide option if 50/50 is used and this option should be hidden
          if (fiftyFiftyUsed && hiddenOptions.includes(optionIndex)) {
            return (
              <div key={optionIndex} className="option option-fifty-fifty-hidden">
                <div className="option-label">{String.fromCharCode(65 + optionIndex)}</div>
                <div className="option-text">
                  {renderMathAndHTML(option)}
                </div>
                <span className="red-fifty">50</span>
              </div>
            );
          }

          const isCorrectOption = optionIndex === question.answer;
          const isUserSelected = optionIndex === userAnswer;
          const isRetrySelected = optionIndex === retryAnswer;

          return (
            <div 
              key={optionIndex} 
              className={getOptionClass(optionIndex)}
              onClick={() => handleOptionClick(optionIndex)}
              style={{ 
                cursor: (retryMode && !retryCompleted && (getStatusInfo().status === 'incorrect' || getStatusInfo().status === 'skipped')) ? 'pointer' : 'default' 
              }}
            >
              <div className="option-label">{String.fromCharCode(65 + optionIndex)}</div>
              <div className="option-text">
                {renderMathAndHTML(option)}
              </div>

              {/* Show marks in normal mode */}
              {!retryMode && (
                <>
                  {isUserSelected && (
                    <div className="user-mark">
                      {isCorrectOption ? (<svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>) : (<svg className="result-cross-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg>)}
                    </div>
                  )}
                  {isCorrectOption && !isUserSelected && (
                    <div className="correct-mark" aria-label="Correct answer"><svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></div>
                  )}
                </>
              )}

              {/* Show marks in retry mode */}
              {retryMode && (
                <>
                  {/* For correct questions that haven't been retried - show original marks */}
                  {getStatusInfo().status === 'correct' && retryAnswer === undefined && (
                    <>
                      {isUserSelected && (
                        <div className="user-mark">
                          {isCorrectOption ? (<svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>) : (<svg className="result-cross-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg>)}
                        </div>
                      )}
                      {isCorrectOption && !isUserSelected && (
                        <div className="correct-mark" aria-label="Correct answer"><svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></div>
                      )}
                    </>
                  )}

                  {/* For incorrect/skipped questions after retry answer */}
                  {getStatusInfo().status !== 'correct' && retryAnswer !== undefined && (
                    <>
                      {/* Correct answer indicator (when not retry selected) */}
                      {isCorrectOption && !isRetrySelected && (
                        <div className="correct-mark" aria-label="Correct answer"><svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></div>
                      )}

                      {/* Retry answer selected - check if same as original */}
                      {isRetrySelected && (
                        <div className="user-mark retry-mark">
                          {isCorrectOption ? (
                            <><svg className="result-retry-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M18 16a7 7 0 0 1-12 2l-2-6"/></svg><svg className="result-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg></>  // Retry correct
                          ) : userAnswer === retryAnswer ? (
                            <><svg className="result-retry-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M18 16a7 7 0 0 1-12 2l-2-6"/></svg><svg className="result-cross-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg></>  // Same wrong answer - retry + cross
                          ) : (
                            <><svg className="result-retry-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M18 16a7 7 0 0 1-12 2l-2-6"/></svg></>     // Different wrong retry - only retry icon
                          )}
                        </div>
                      )}

                      {/* Previous wrong answer (when different from retry) */}
                      {isUserSelected && !isRetrySelected && !isCorrectOption && userAnswer !== retryAnswer && (
                        <div className="user-mark">
                          <svg className="result-cross-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg> {/* Previous wrong answer mark */}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {question.explanation && (!retryMode || retryAnswer !== undefined || getStatusInfo().status === 'correct') && (
        <div className="explanation">
          <div className="explanation-header"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M9 15c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7"/></svg><span>Explanation</span></div>
          <div className="explanation-text">
                        {renderMathAndHTML(question.explanation)}
          </div>
        </div>
      )}
    </div>
  );
};

export default QuestionCard;