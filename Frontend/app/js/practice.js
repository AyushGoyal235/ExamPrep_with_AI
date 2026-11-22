(function () {
  const S = ExamStore;
  S.mountSidebar("practice");

  const $ = (id) => document.getElementById(id);

  let activeQuestion = null;
  let questionStartTime = Date.now();
  let searchDebounceTimeout = null;

  // Load questions from backend API
  async function renderList() {
    const topic = $("topicFilter").value;
    const diff = $("difficultyFilter").value;
    const search = $("searchInput") ? $("searchInput").value.trim() : "";
    const status = $("statusFilter") ? $("statusFilter").value : "all";

    $("questionList").innerHTML = `
      <div class="empty-state" style="padding: 40px 20px;">
        <div style="font-size: 24px; color: var(--purple); margin-bottom: 8px;">↻</div>
        <p>Loading questions...</p>
      </div>
    `;

    const params = new URLSearchParams();
    if (topic && topic !== "All topics") params.set("topic", topic);
    if (diff && diff !== "All levels") params.set("difficulty", diff);
    if (search) params.set("search", search);
    if (status && status !== "all") params.set("status", status);

    try {
      const res = await fetch(`/api/questions?${params.toString()}`, {
        credentials: "same-origin"
      });

      if (!res.ok) {
        throw new Error("Unable to load questions from server.");
      }

      const result = await res.json();
      const qs = result.data || [];

      $("questionCount").textContent = `${result.total !== undefined ? result.total : qs.length} questions`;

      if (!qs.length) {
        $("questionList").innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">⌘</div>
            <b>No questions match these filters</b>
            <p>Try clearing your search keyword or switching topic/difficulty filters.</p>
          </div>
        `;
        return;
      }

      $("questionList").innerHTML = qs
        .map((q) => {
          const solvedBadge = q.isSolved
            ? `<span class="solved-badge">✓ Solved</span>`
            : "";

          return `
            <button class="question-card" data-id="${q._id}">
              <div class="question-card-top">
                <div style="display: flex; gap: 8px; align-items: center;">
                  <span class="topic-tag">${S.escapeHTML(q.topic)}</span>
                  <span class="difficulty difficulty-${q.difficulty.toLowerCase()}">${q.difficulty}</span>
                </div>
                ${solvedBadge}
              </div>
              <h3>${S.escapeHTML(q.title)}</h3>
              <p>${S.escapeHTML(q.description)}</p>
              <span class="question-open">
                <span>${q.isSolved ? "Practice again" : "Attempt question"}</span>
                <b>→</b>
              </span>
            </button>
          `;
        })
        .join("");

      document.querySelectorAll(".question-card").forEach((el) => {
        el.addEventListener("click", () => openQuestion(el.dataset.id));
      });
    } catch (err) {
      console.error("Fetch questions failed:", err);
      $("questionList").innerHTML = `
        <div class="empty-state">
          <div style="color: #d93838; font-size: 24px; margin-bottom: 8px;">⚠</div>
          <b>Could not load questions</b>
          <p>${S.escapeHTML(err.message)}</p>
          <button class="btn btn-outline btn-small" onclick="location.reload()" style="margin-top: 10px;">Retry</button>
        </div>
      `;
    }
  }

  // Open question detail modal
  async function openQuestion(id) {
    try {
      const res = await fetch(`/api/questions/${id}`, {
        credentials: "same-origin"
      });

      if (!res.ok) {
        throw new Error("Failed to load question details.");
      }

      const result = await res.json();
      activeQuestion = result.data;
      questionStartTime = Date.now();

      const q = activeQuestion;
      const solvedText = q.isSolved
        ? `<span class="solved-badge" style="margin-left: 8px;">✓ Previously Solved</span>`
        : "";

      // Progressive hints elements
      let hintsHtml = "";
      if (Array.isArray(q.hints) && q.hints.length > 0) {
        hintsHtml = `
          <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line);">
            <div style="font-size: 11px; font-weight: 700; color: #76778f; letter-spacing: 0.5px;">NEED A HINT?</div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              ${q.hints[0] ? `<button type="button" class="hint-toggle-btn" id="hintBtn1">💡 Show Hint 1</button>` : ""}
              ${q.hints[1] ? `<button type="button" class="hint-toggle-btn" id="hintBtn2" style="display: none;">💡 Show Hint 2</button>` : ""}
            </div>
            <div id="hintBox1" class="hint-content-box hidden"></div>
            <div id="hintBox2" class="hint-content-box hidden"></div>
          </div>
        `;
      }

      $("questionDetail").innerHTML = `
        <div class="question-card-top" style="margin-bottom: 8px;">
          <div style="display: flex; gap: 8px; align-items: center;">
            <span class="topic-tag">${S.escapeHTML(q.topic)}</span>
            <span class="difficulty difficulty-${q.difficulty.toLowerCase()}">${q.difficulty}</span>
            ${solvedText}
          </div>
        </div>
        <h2 style="font: 800 20px Manrope; color: var(--text); margin-bottom: 10px;">${S.escapeHTML(q.title)}</h2>
        <p class="question-prompt" style="font-size: 14px; line-height: 1.6; color: #3b3c52;">${S.escapeHTML(q.description)}</p>

        <form id="answerForm">
          <div class="answer-options" style="margin: 18px 0 22px;">
            ${q.options
              .map(
                (o, i) => `
                <label class="answer-option" style="padding: 12px 14px; margin-bottom: 10px;">
                  <input type="radio" name="answer" value="${i}" required>
                  <span class="option-letter">${String.fromCharCode(65 + i)}</span>
                  <span style="font-size: 13px; line-height: 1.5;">${S.escapeHTML(o)}</span>
                </label>
              `
              )
              .join("")}
          </div>

          ${hintsHtml}

          <div style="margin-top: 24px;">
            <button class="btn btn-primary btn-full" type="submit" id="submitBtn">
              Submit answer →
            </button>
          </div>
        </form>

        <div id="answerFeedback"></div>
      `;

      // Bind hint buttons
      if (q.hints && q.hints[0]) {
        const hintBtn1 = document.getElementById("hintBtn1");
        const hintBox1 = document.getElementById("hintBox1");
        const hintBtn2 = document.getElementById("hintBtn2");

        hintBtn1.addEventListener("click", () => {
          hintBox1.textContent = q.hints[0];
          hintBox1.classList.remove("hidden");
          hintBtn1.style.display = "none";
          if (hintBtn2) hintBtn2.style.display = "inline-flex";
        });

        if (q.hints[1]) {
          const hintBox2 = document.getElementById("hintBox2");
          hintBtn2.addEventListener("click", () => {
            hintBox2.textContent = q.hints[1];
            hintBox2.classList.remove("hidden");
            hintBtn2.style.display = "none";
          });
        }
      }

      $("questionModal").classList.remove("hidden");
      $("answerForm").addEventListener("submit", submitAnswer);
    } catch (err) {
      console.error("Failed to open question:", err);
      alert(err.message || "Failed to load question details.");
    }
  }

  // Handle answer submission
  async function submitAnswer(e) {
    e.preventDefault();

    const submitBtn = document.getElementById("submitBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Checking answer...";

    const picked = Number(new FormData(e.target).get("answer"));
    const timeTaken = Math.round((Date.now() - questionStartTime) / 1000);

    try {
      const response = await fetch("/api/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          questionId: activeQuestion._id,
          selectedOption: picked,
          timeTaken
        })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || "Failed to submit attempt.");
      }

      const result = await response.json();
      const attemptData = result.data;
      const isCorrect = attemptData.isCorrect;

      // Disable inputs in form
      $("answerForm").querySelectorAll("input").forEach((inp) => (inp.disabled = true));
      $("answerForm").querySelector("button[type='submit']").style.display = "none";

      const correctChoiceText = activeQuestion.options[attemptData.correctAnswer];

      $("answerFeedback").innerHTML = `
        <div class="feedback-box ${isCorrect ? "feedback-correct" : "feedback-incorrect"}" style="margin-top: 18px;">
          <h3>${isCorrect ? "Correct answer! ✓" : "Not quite — added to Smart Revision ↻"}</h3>
          ${!isCorrect ? `<p style="font-weight: 600; margin-bottom: 8px;">Correct Answer: ${String.fromCharCode(65 + attemptData.correctAnswer)}. ${S.escapeHTML(correctChoiceText)}</p>` : ""}
          <p>${S.escapeHTML(attemptData.explanation)}</p>
          <div class="feedback-actions" style="margin-top: 16px;">
            <button id="continueQuestion" class="btn ${isCorrect ? "btn-primary" : "btn-outline"}">
              ${isCorrect ? "Continue practicing" : "Got it, continue"} →
            </button>
            ${!isCorrect ? `<a class="text-link" href="revision.html" style="font-weight: 700;">Open Smart Revision queue →</a>` : ""}
          </div>
        </div>
      `;

      $("continueQuestion").addEventListener("click", () => {
        $("questionModal").classList.add("hidden");
        renderList();
      });
    } catch (err) {
      console.error("Attempt submission error:", err);
      alert(err.message || "Failed to submit attempt.");
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit answer →";
    }
  }

  // Filter change events
  $("topicFilter").addEventListener("change", renderList);
  $("difficultyFilter").addEventListener("change", renderList);
  if ($("statusFilter")) $("statusFilter").addEventListener("change", renderList);

  if ($("searchInput")) {
    $("searchInput").addEventListener("input", () => {
      clearTimeout(searchDebounceTimeout);
      searchDebounceTimeout = setTimeout(renderList, 300);
    });
  }

  // Modal close handlers
  $("closeModal").addEventListener("click", () => {
    $("questionModal").classList.add("hidden");
  });

  $("questionModal").addEventListener("click", (e) => {
    if (e.target.dataset.close) {
      $("questionModal").classList.add("hidden");
    }
  });

  // Initial load
  renderList();
  const requestedQuestionId = new URLSearchParams(window.location.search).get("question");
  if (requestedQuestionId) {
    setTimeout(() => openQuestion(requestedQuestionId), 100);
  }
})();
