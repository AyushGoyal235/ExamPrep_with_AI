(function () {
  const S = ExamStore;
  S.mountSidebar("assessment");

  let questions = [];
  let currentIndex = 0;
  let userAnswers = {}; // questionId -> selectedOption (0..3)
  let questionTimes = {}; // questionId -> seconds
  let currentQuestionStartTime = Date.now();
  let totalSeconds = 0;
  let timerInterval = null;
  let isSubmitting = false;
  let draftSaveTimeout = null;

  const loadingState = document.getElementById("loadingState");
  const quizContainer = document.getElementById("quizContainer");
  const resultsContainer = document.getElementById("resultsContainer");

  // DOM Elements
  const currentQNum = document.getElementById("currentQNum");
  const totalQNum = document.getElementById("totalQNum");
  const progressFill = document.getElementById("progressFill");
  const timerDisplay = document.getElementById("timerDisplay");
  const qTopic = document.getElementById("qTopic");
  const qDifficulty = document.getElementById("qDifficulty");
  const qTitle = document.getElementById("qTitle");
  const qPrompt = document.getElementById("qPrompt");
  const optionsContainer = document.getElementById("optionsContainer");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const submitAssessmentBtn = document.getElementById("submitAssessmentBtn");
  const answeredCounter = document.getElementById("answeredCounter");

  // Confirmation Modal
  const confirmModal = document.getElementById("confirmModal");
  const modalBackdrop = document.getElementById("modalBackdrop");
  const cancelModalBtn = document.getElementById("cancelModalBtn");
  const confirmSubmitBtn = document.getElementById("confirmSubmitBtn");
  const confirmModalText = document.getElementById("confirmModalText");

  // Fetch assessment questions from backend
  async function fetchQuestions() {
    try {
      const retryRequested = new URLSearchParams(window.location.search).get("retry") === "1";
      if (!retryRequested) {
        const draftResponse = await fetch("/api/assessment/draft", { credentials: "same-origin" });
        if (!draftResponse.ok) throw new Error("Unable to check your saved assessment.");
        const draftResult = await draftResponse.json();
        if (!draftResult.data && await showLatestAssessment()) return;
      }

      const res = await fetch(`/api/assessment/questions${retryRequested ? "?retry=1" : ""}`, {
        credentials: "same-origin"
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to load assessment questions.");
      }

      const result = await res.json();
      questions = result.data || [];

      if (questions.length !== 15) {
        throw new Error("A complete set of 15 assessment questions is not available.");
      }

      totalQNum.textContent = questions.length;
      await restoreDraft();
      if (retryRequested) {
        userAnswers = {};
        questionTimes = {};
        currentIndex = 0;
        totalSeconds = 0;
      }

      loadingState.classList.add("hidden");
      quizContainer.classList.remove("hidden");
      startTimer();
      renderCurrentQuestion();
    } catch (err) {
      console.error("Load assessment error:", err);
      loadingState.innerHTML = `
        <div style="color: #d93838; font-size: 32px; margin-bottom: 12px;">⚠</div>
        <h3>Failed to load diagnostic assessment</h3>
        <p class="muted" style="margin-bottom: 20px;">${S.escapeHTML(err.message)}</p>
        <button class="btn btn-primary" onclick="location.reload()">Retry Loading</button>
      `;
    }
  }

  async function showLatestAssessment() {
    const historyResponse = await fetch("/api/assessment/history", { credentials: "same-origin" });
    if (!historyResponse.ok) throw new Error("Unable to load your assessment history.");
    const historyResult = await historyResponse.json();
    const latest = historyResult.data?.[0];
    if (!latest) return false;

    const detailResponse = await fetch(`/api/assessment/history/${latest._id}`, {
      credentials: "same-origin"
    });
    if (!detailResponse.ok) throw new Error("Unable to restore your previous assessment result.");
    const detailResult = await detailResponse.json();
    const assessment = detailResult.data;
    const unanswered = assessment.answers.filter((answer) =>
      answer.selectedOption === null || answer.selectedOption === undefined
    ).length;
    const incorrect = assessment.answers.filter((answer) => !answer.correct).length;
    const totalSeconds = assessment.answers.reduce((total, answer) => total + (answer.timeTaken || 0), 0);

    loadingState.classList.add("hidden");
    renderResults({
      assessmentId: assessment._id,
      score: assessment.score,
      totalQuestions: assessment.totalQuestions,
      accuracy: assessment.accuracy,
      totalSeconds,
      topicWiseResults: assessment.topicWiseResults,
      strongTopics: assessment.topicWiseResults.filter((row) => row.accuracy >= 70).map((row) => row.topic),
      weakTopics: assessment.topicWiseResults.filter((row) => row.accuracy < 70).map((row) => row.topic),
      detailedReview: assessment.detailedReview,
      incorrect,
      unanswered
    });
    return true;
  }

  function startTimer() {
    currentQuestionStartTime = Date.now();
    timerInterval = setInterval(() => {
      totalSeconds++;
      const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
      const secs = String(totalSeconds % 60).padStart(2, "0");
      timerDisplay.textContent = `${mins}:${secs}`;
    }, 1000);
  }

  function saveDraftSoon() {
    clearTimeout(draftSaveTimeout);
    draftSaveTimeout = setTimeout(saveDraft, 400);
  }

  async function saveDraft() {
    if (!questions.length || isSubmitting) return;
    recordCurrentQuestionTime();
    try {
      await fetch("/api/assessment/draft", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentIndex,
          answers: userAnswers,
          questionTimes,
          totalSeconds,
          questionIds: questions.map((question) => question._id)
        }),
        keepalive: true
      });
    } catch (error) {
      console.warn("Could not save assessment draft:", error);
    }
  }

  async function restoreDraft() {
    try {
      const response = await fetch("/api/assessment/draft", { credentials: "same-origin" });
      if (!response.ok) return;
      const result = await response.json();
      const draft = result.data;
      if (!draft) return;

      if (draft.answers && typeof draft.answers === "object") userAnswers = draft.answers;
      if (draft.questionTimes && typeof draft.questionTimes === "object") questionTimes = draft.questionTimes;
      if (Number.isInteger(draft.currentIndex)) {
        currentIndex = Math.max(0, Math.min(draft.currentIndex, questions.length - 1));
      }
      if (Number.isFinite(draft.totalSeconds)) totalSeconds = Math.max(0, draft.totalSeconds);
      const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
      const secs = String(totalSeconds % 60).padStart(2, "0");
      if (timerDisplay) timerDisplay.textContent = `${mins}:${secs}`;
      return true;
    } catch (error) {
      console.warn("Could not restore assessment draft:", error);
    }
    return false;
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    window.addEventListener("pagehide", () => {
      clearTimeout(draftSaveTimeout);
      saveDraft();
    });
  }

  function recordCurrentQuestionTime() {
    if (!questions[currentIndex]) return;
    const qId = questions[currentIndex]._id;
    const elapsed = Math.round((Date.now() - currentQuestionStartTime) / 1000);
    questionTimes[qId] = (questionTimes[qId] || 0) + elapsed;
    currentQuestionStartTime = Date.now();
  }

  function renderCurrentQuestion() {
    recordCurrentQuestionTime();

    const q = questions[currentIndex];
    currentQNum.textContent = currentIndex + 1;
    progressFill.style.width = `${((currentIndex + 1) / questions.length) * 100}%`;

    qTopic.textContent = q.topic;
    qDifficulty.textContent = q.difficulty;
    qDifficulty.className = `difficulty difficulty-${q.difficulty.toLowerCase()}`;
    qTitle.textContent = q.title;
    qPrompt.textContent = q.description;

    const selected = userAnswers[q._id];

    optionsContainer.innerHTML = q.options
      .map((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const isSelected = selected === idx;
        return `
          <div class="assessment-option ${isSelected ? "selected" : ""}" data-index="${idx}">
            <div class="assessment-option-letter">${letter}</div>
            <div style="font-size: 14px; line-height: 1.5; color: #2d2e42;">${S.escapeHTML(opt)}</div>
          </div>
        `;
      })
      .join("");

    // Bind option click
    optionsContainer.querySelectorAll(".assessment-option").forEach((optEl) => {
      optEl.addEventListener("click", () => {
        const choiceIdx = Number(optEl.dataset.index);
        userAnswers[q._id] = choiceIdx;

        optionsContainer.querySelectorAll(".assessment-option").forEach((el) => {
          el.classList.toggle("selected", Number(el.dataset.index) === choiceIdx);
        });

        updateAnsweredCount();
        saveDraftSoon();
      });
    });

    // Update navigation button states
    prevBtn.disabled = currentIndex === 0;

    const isLast = currentIndex === questions.length - 1;
    if (isLast) {
      nextBtn.classList.add("hidden");
      submitAssessmentBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.remove("hidden");
      submitAssessmentBtn.classList.add("hidden");
    }

    updateAnsweredCount();
  }

  function updateAnsweredCount() {
    const answeredCount = Object.keys(userAnswers).length;
    answeredCounter.textContent = `${answeredCount} of ${questions.length} answered`;
    const nav = document.getElementById("questionNavIndicators");
    if (nav) {
      nav.innerHTML = questions.map((question, index) => {
        const answered = userAnswers[question._id] !== undefined;
        return `<button type="button" class="btn btn-small ${answered ? "btn-primary" : "btn-outline"}" data-assessment-index="${index}" style="min-width:36px;padding:6px 8px;">${index + 1}</button>`;
      }).join("");
      nav.querySelectorAll("[data-assessment-index]").forEach((button) => {
        button.addEventListener("click", () => {
          recordCurrentQuestionTime();
          currentIndex = Number(button.dataset.assessmentIndex);
          saveDraftSoon();
          renderCurrentQuestion();
        });
      });
    }
  }

  // Next / Prev button events
  nextBtn.addEventListener("click", () => {
    if (currentIndex < questions.length - 1) {
      recordCurrentQuestionTime();
      currentIndex++;
      saveDraftSoon();
      renderCurrentQuestion();
    }
  });

  prevBtn.addEventListener("click", () => {
    if (currentIndex > 0) {
      recordCurrentQuestionTime();
      currentIndex--;
      saveDraftSoon();
      renderCurrentQuestion();
    }
  });

  // Open Submit Confirmation Modal
  submitAssessmentBtn.addEventListener("click", () => {
    recordCurrentQuestionTime();
    const answeredCount = Object.keys(userAnswers).length;
    const totalCount = questions.length;

    if (answeredCount < totalCount) {
      confirmModalText.innerHTML = `
        You have answered <b>${answeredCount}</b> of <b>${totalCount}</b> questions.<br>
        Unanswered questions will be evaluated as incorrect. Are you sure you want to proceed?
      `;
    } else {
      confirmModalText.innerHTML = `
        You have answered all <b>${totalCount}</b> questions.<br>
        Once submitted, your baseline topic mastery and personalized study plan will be generated.
      `;
    }

    confirmModal.classList.remove("hidden");
  });

  function closeModal() {
    confirmModal.classList.add("hidden");
  }

  cancelModalBtn.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", closeModal);

  // Submit assessment payload to backend
  confirmSubmitBtn.addEventListener("click", async () => {
    if (isSubmitting) return;
    isSubmitting = true;
    confirmSubmitBtn.disabled = true;
    confirmSubmitBtn.textContent = "Evaluating...";

    recordCurrentQuestionTime();

    const formattedAnswers = questions.map((q) => ({
      questionId: q._id,
      selectedOption: userAnswers[q._id] !== undefined
        ? (q.optionOrder?.[userAnswers[q._id]] ?? userAnswers[q._id])
        : null,
      timeTaken: questionTimes[q._id] || 0
    }));

    try {
      const response = await fetch("/api/assessment/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ answers: formattedAnswers })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || "Failed to submit assessment.");
      }

      const result = await response.json();
      await fetch("/api/assessment/draft", {
        method: "DELETE",
        credentials: "same-origin"
      }).catch(() => {});
      closeModal();
      stopTimer();
      renderResults(result.data);
    } catch (err) {
      console.error("Submission error:", err);
      alert(err.message || "Submission failed. Please try again.");
      confirmSubmitBtn.disabled = false;
      confirmSubmitBtn.textContent = "Confirm & Submit ✓";
      isSubmitting = false;
    }
  });

  // Render comprehensive results view
  function renderResults(data) {
    quizContainer.classList.add("hidden");
    resultsContainer.classList.remove("hidden");

    // Scroll to top
    window.scrollTo({ top: 0, behavior: "smooth" });

    const totalQuestions = Number(data.totalQuestions) || 0;
    const score = Number(data.score) || 0;
    const accuracy = Math.max(0, Math.min(100, Number(data.accuracy) || 0));
    const detailedReview = Array.isArray(data.detailedReview) ? data.detailedReview : [];
    const unansweredCount = data.unanswered !== undefined
      ? Number(data.unanswered) || 0
      : detailedReview.filter((item) => item.isUnanswered).length;
    const notCorrectCount = data.incorrect !== undefined
      ? Number(data.incorrect) || 0
      : detailedReview.filter((item) => !item.isCorrect).length;
    const incorrectCount = Math.max(0, notCorrectCount - unansweredCount);
    const elapsedSeconds = Math.max(0, Number(data.totalSeconds ?? totalSeconds) || 0);

    document.getElementById("resultsAccuracy").innerHTML = `${accuracy}<span>%</span>`;
    document.getElementById("resultsProgressBar").style.width = `${accuracy}%`;
    document.getElementById("statTotalQuestions").textContent = totalQuestions;
    document.getElementById("statScore").textContent = score;
    document.getElementById("statIncorrect").textContent = incorrectCount;
    document.getElementById("statUnanswered").textContent = unansweredCount;
    document.getElementById("statAccuracyValue").textContent = `${accuracy}%`;
    document.getElementById("baselineScoreBadge").textContent =
      `BASELINE ${score}/${totalQuestions} · ${accuracy}%`;
    document.getElementById("resultFeedbackText").textContent =
      `Assessment complete: ${score} of ${totalQuestions} answers were correct. Review the topic breakdown and use the recommendations below for your next study session.`;

    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    document.getElementById("statTime").textContent = `${mins}m ${secs}s`;

    // Strong / Weak Topic badges
    const weakContainer = document.getElementById("statWeakTopics");
    const weakTopics = Array.isArray(data.weakTopics) ? data.weakTopics : [];
    if (weakTopics.length) {
      weakContainer.innerHTML = weakTopics
        .map((t) => `<span class="topic-badge weak">${S.escapeHTML(t)}</span>`)
        .join("");
    } else {
      weakContainer.innerHTML = `<span class="muted">No weak topics identified.</span>`;
    }

    const strongContainer = document.getElementById("statStrongTopics");
    const strongTopics = Array.isArray(data.strongTopics) ? data.strongTopics : [];
    if (strongTopics.length) {
      strongContainer.innerHTML = strongTopics
        .map((t) => `<span class="topic-badge strong">${S.escapeHTML(t)}</span>`)
        .join("");
    } else {
      strongContainer.innerHTML = `<span class="muted">Keep practicing to build strong topics.</span>`;
    }
    document.getElementById("recommendedNextSteps").textContent = weakTopics.length
      ? `Start with ${weakTopics[0]}: review your missed answers, then complete a few related practice questions before your next assessment.`
      : "Continue with mixed-topic practice and gradually increase difficulty. Your daily plan is available in Study Planner.";

    // Topic Performance Breakdown Bars
    const colors = ["#7567e8", "#8d7ff0", "#a99ef5", "#bcb4f8", "#d0cbfb", "#dedbfc", "#9284f6", "#7e70e9"];
    const breakdownEl = document.getElementById("topicBreakdownContainer");
    const topicWiseResults = (Array.isArray(data.topicWiseResults) ? data.topicWiseResults : [])
      .map((tw) => ({
        ...tw,
        initialMastery: Number(tw.correct) === 0
          ? 0
          : Number(tw.initialMastery) || 0
      }));
    breakdownEl.innerHTML = topicWiseResults
      .map((tw, idx) => {
        const bg = colors[idx % colors.length];
        return `
          <div class="mastery-row">
            <div class="bar-label">
              <span>${S.escapeHTML(tw.topic)} (${tw.correct}/${tw.total} correct)</span>
              <b>${tw.initialMastery}% Mastery</b>
            </div>
            <div class="bar-track">
              <i style="width: ${tw.initialMastery}%; background: ${bg};"></i>
            </div>
          </div>
        `;
      })
      .join("");

    // Detailed Question-by-Question Review
    const reviewEl = document.getElementById("detailedReviewContainer");
    reviewEl.innerHTML = detailedReview
      .map((item, idx) => {
        const statusClass = item.isCorrect ? "correct" : "incorrect";
        const statusBadge = item.isCorrect
          ? `<span style="color: var(--green); font-weight: 700; font-size: 13px;">✓ Correct</span>`
          : `<span style="color: var(--orange); font-weight: 700; font-size: 13px;">✕ Incorrect (Added to Smart Revision)</span>`;

        const yourChoiceText = item.options[item.selectedOption] || "None selected";
        const correctChoiceText = item.options[item.correctAnswer];
        const yourChoiceLabel = item.isUnanswered || item.selectedOption === null
          ? "None selected"
          : `${String.fromCharCode(65 + item.selectedOption)}. ${S.escapeHTML(yourChoiceText)}`;

        return `
          <article class="review-item ${statusClass}">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span class="section-number">QUESTION ${idx + 1} · ${S.escapeHTML(item.topic)}</span>
              ${statusBadge}
            </div>
            <h4 style="font: 700 16px Manrope; color: var(--text); margin: 0 0 10px;">${S.escapeHTML(item.title)}</h4>
            <p style="font-size: 13px; color: #4b4c62; margin-bottom: 14px; line-height: 1.6;">${S.escapeHTML(item.description)}</p>

            <div style="background: #f7f8fd; padding: 12px 16px; border-radius: 8px; margin-bottom: 12px; font-size: 13px; line-height: 1.6;">
              <div><b>Your Answer:</b> <span style="color: ${item.isCorrect ? "var(--green)" : "#c53030"}">${yourChoiceLabel}</span></div>
              ${!item.isCorrect ? `<div><b>Correct Answer:</b> <span style="color: var(--green); font-weight: 600;">${String.fromCharCode(65 + item.correctAnswer)}. ${S.escapeHTML(correctChoiceText)}</span></div>` : ""}
            </div>

            <div style="font-size: 13px; color: #585970; line-height: 1.6;">
              <b style="color: var(--text);">Explanation:</b> ${S.escapeHTML(item.explanation)}
            </div>
          </article>
        `;
      })
      .join("");

    loadAssessmentHistory();
  }

  async function loadAssessmentHistory() {
    const container = document.getElementById("assessmentHistoryContainer");
    if (!container) return;
    try {
      const response = await fetch("/api/assessment/history", { credentials: "same-origin" });
      if (!response.ok) throw new Error("Unable to load assessment history.");
      const result = await response.json();
      const attempts = result.data || [];
      container.innerHTML = attempts.length
        ? attempts.map((attempt) =>
            `<button type="button" class="recent-item" data-history-id="${attempt._id}" style="width:100%;text-align:left;border:0;background:transparent;cursor:pointer;">
              <span class="recent-icon success">✓</span>
              <div class="recent-info"><b>${attempt.score} / ${attempt.totalQuestions} correct</b><small>${new Date(attempt.completedAt).toLocaleString()}</small></div>
              <span class="result-pill result-good">${attempt.accuracy}%</span>
            </button>`
          ).join("")
        : `<div class="empty-state compact-empty">No previous attempts yet.</div>`;
      container.querySelectorAll("[data-history-id]").forEach((button) => {
        button.addEventListener("click", async () => {
          const detailResponse = await fetch(`/api/assessment/history/${button.dataset.historyId}`, {
            credentials: "same-origin"
          });
          if (!detailResponse.ok) return;
          const detailResult = await detailResponse.json();
          const assessment = detailResult.data;
          const unanswered = assessment.answers.filter((answer) =>
            answer.selectedOption === null || answer.selectedOption === undefined
          ).length;
          renderResults({
            assessmentId: assessment._id,
            score: assessment.score,
            totalQuestions: assessment.totalQuestions,
            accuracy: assessment.accuracy,
            totalSeconds: assessment.answers.reduce((total, answer) => total + (answer.timeTaken || 0), 0),
            topicWiseResults: assessment.topicWiseResults,
            strongTopics: assessment.topicWiseResults.filter((row) => row.accuracy >= 70).map((row) => row.topic),
            weakTopics: assessment.topicWiseResults.filter((row) => row.accuracy < 70).map((row) => row.topic),
            detailedReview: assessment.detailedReview,
            incorrect: assessment.answers.filter((answer) => !answer.correct).length,
            unanswered
          });
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
    } catch (error) {
      container.innerHTML =
        `<div class="empty-state compact-empty">${S.escapeHTML(error.message)}</div>`;
    }
  }

  fetchQuestions();
  const retryButton = document.getElementById("retryAssessmentButton");
  if (retryButton) {
    retryButton.addEventListener("click", async () => {
      if (!confirm("Are you sure you want to start a new diagnostic assessment? Your previous result will be saved in history.")) {
        return;
      }

      retryButton.disabled = true;
      retryButton.textContent = "Loading new assessment...";
      try {
        const response = await fetch("/api/assessment/questions?retry=1", {
          credentials: "same-origin"
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.message || "Unable to start a new assessment.");
        }

        const result = await response.json();
        if (!Array.isArray(result.data) || result.data.length !== 15) {
          throw new Error("A complete set of 15 assessment questions is not available.");
        }

        stopTimer();
        clearTimeout(draftSaveTimeout);
        questions = result.data;
        currentIndex = 0;
        userAnswers = {};
        questionTimes = {};
        totalSeconds = 0;
        currentQuestionStartTime = Date.now();
        isSubmitting = false;
        totalQNum.textContent = questions.length;
        timerDisplay.textContent = "00:00";
        confirmSubmitBtn.disabled = false;
        confirmSubmitBtn.textContent = "Confirm & Submit ✓";
        confirmModal.classList.add("hidden");
        resultsContainer.classList.add("hidden");
        quizContainer.classList.remove("hidden");
        startTimer();
        renderCurrentQuestion();
        saveDraftSoon();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        console.error("Retry assessment error:", error);
        alert(error.message || "Unable to start a new assessment.");
      } finally {
        retryButton.disabled = false;
        retryButton.textContent = "Retry Assessment";
      }
    });
  }

  document.getElementById("reviewAnswersButton")?.addEventListener("click", () => {
    document.getElementById("assessmentReviewSection")?.scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("viewAssessmentHistoryButton")?.addEventListener("click", () => {
    document.getElementById("assessmentHistorySection")?.scrollIntoView({ behavior: "smooth" });
  });
})();
