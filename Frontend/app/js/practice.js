(function () {
  const S = ExamStore;
  S.mountSidebar("practice");
  const $ = (id) => document.getElementById(id);
  let activeQuestion = null;
  let questionStartTime = Date.now();
  let mcqDebounce = null;
  let codingDebounce = null;
  let currentMode = "coding";

  function syncModeUrl(mode) {
    const params = new URLSearchParams(location.search);
    params.set("mode", mode);
    const topic = $("codingTopicFilter").value;
    if (mode === "coding" && topic && topic !== "All topics") {
      params.set("topic", topic);
    } else {
      params.delete("topic");
    }
    history.replaceState(null, "", `${location.pathname}?${params.toString()}`);
  }

  function setMode(mode, updateUrl = true) {
    currentMode = mode === "mcqs" ? "mcqs" : "coding";
    const coding = currentMode === "coding";
    $("codingPanel").hidden = !coding;
    $("mcqPanel").hidden = coding;
    $("codingTab").className = coding ? "btn btn-primary" : "btn btn-outline";
    $("mcqTab").className = coding ? "btn btn-outline" : "btn btn-primary";
    if (updateUrl) syncModeUrl(currentMode);
  }

  async function renderCoding() {
    const params = new URLSearchParams({
      topic: $("codingTopicFilter").value,
      difficulty: $("codingDifficultyFilter").value,
      status: $("codingStatusFilter").value,
      search: $("codingSearchInput").value.trim()
    });
    $("codingQuestionList").innerHTML = `<div class="empty-state"><p>Loading coding questions...</p></div>`;
    try {
      const response = await fetch(`/api/questions/leetcode/bank?${params}`, { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to load coding questions.");
      $("codingQuestionCount").textContent = `${result.total} questions`;

      if (!result.data.length) {
        $("codingQuestionList").innerHTML = `<div class="empty-state"><b>No coding questions match these filters</b></div>`;
        return;
      }
      $("codingQuestionList").innerHTML = result.data.map((problem) => `
        <article class="question-card ${problem.status === "solved" ? "task-done" : ""}">
          <div class="question-card-top">
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="topic-tag">${S.escapeHTML(problem.topic)}</span>
              <span class="difficulty difficulty-${problem.difficulty.toLowerCase()}">${problem.difficulty}</span>
            </div>
            ${problem.status === "solved" ? `<span class="solved-badge">✓ Solved</span>` : ""}
          </div>
          <h3>${S.escapeHTML(problem.title)}</h3>
          <div style="display:flex;gap:8px;margin-top:14px;">
            <a class="btn btn-primary btn-small" href="${S.escapeHTML(problem.url)}" target="_blank" rel="noopener noreferrer">Open LeetCode</a>
            <button class="btn ${problem.status === "solved" ? "btn-outline" : ""} btn-small" data-coding-slug="${S.escapeHTML(problem.slug)}" data-coding-status="${problem.status === "solved" ? "pending" : "solved"}">
              ${problem.status === "solved" ? "Mark as Pending" : "Mark as Solved"}
            </button>
          </div>
        </article>
      `).join("");

      document.querySelectorAll("[data-coding-slug]").forEach((button) => {
        button.addEventListener("click", async () => {
          button.disabled = true;
          const update = await fetch(`/api/questions/leetcode/${encodeURIComponent(button.dataset.codingSlug)}/status`, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: button.dataset.codingStatus })
          });
          if (update.ok) renderCoding();
          else button.disabled = false;
        });
      });
    } catch (error) {
      $("codingQuestionList").innerHTML = `<div class="empty-state"><b>Could not load coding questions</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }
  }

  async function loadCodingTopics() {
    const response = await fetch("/api/questions/leetcode/bank", { credentials: "same-origin" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to load coding topics.");
    if (!Array.isArray(result.topics)) throw new Error("The coding topic list is unavailable.");
    result.topics.forEach((topic) => {
      const option = document.createElement("option");
      option.textContent = topic;
      $("codingTopicFilter").appendChild(option);
    });
    return result.topics;
  }

  async function renderMcqs() {
    const params = new URLSearchParams();
    if ($("topicFilter").value !== "All topics") params.set("topic", $("topicFilter").value);
    if ($("difficultyFilter").value !== "All levels") params.set("difficulty", $("difficultyFilter").value);
    if ($("statusFilter").value !== "all") params.set("status", $("statusFilter").value);
    if ($("searchInput").value.trim()) params.set("search", $("searchInput").value.trim());
    $("questionList").innerHTML = `<div class="empty-state"><p>Loading concept MCQs...</p></div>`;
    try {
      const response = await fetch(`/api/questions?${params}`, { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to load MCQs.");
      $("questionCount").textContent = `${result.total} questions`;
      if (!result.data.length) {
        $("questionList").innerHTML = `<div class="empty-state"><b>No MCQs match these filters</b></div>`;
        return;
      }
      $("questionList").innerHTML = result.data.map((q) => `
        <button class="question-card" data-mcq-id="${q._id}">
          <div class="question-card-top">
            <div style="display:flex;gap:8px;align-items:center;"><span class="topic-tag">${S.escapeHTML(q.topic)}</span><span class="difficulty difficulty-${q.difficulty.toLowerCase()}">${q.difficulty}</span></div>
            ${q.isSolved ? `<span class="solved-badge">✓ Solved</span>` : ""}
          </div>
          <h3>${S.escapeHTML(q.title)}</h3>
          <p>${S.escapeHTML(q.description)}</p>
        </button>
      `).join("");
      document.querySelectorAll("[data-mcq-id]").forEach((card) => card.addEventListener("click", () => openMcq(card.dataset.mcqId)));
    } catch (error) {
      $("questionList").innerHTML = `<div class="empty-state"><b>Could not load MCQs</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }
  }

  async function openMcq(id) {
    const response = await fetch(`/api/questions/${id}`, { credentials: "same-origin" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to load MCQ.");
    activeQuestion = result.data;
    questionStartTime = Date.now();
    $("questionDetail").innerHTML = `
      <div class="question-card-top"><span class="topic-tag">${S.escapeHTML(activeQuestion.topic)}</span><span class="difficulty difficulty-${activeQuestion.difficulty.toLowerCase()}">${activeQuestion.difficulty}</span></div>
      <h2 style="margin:10px 0">${S.escapeHTML(activeQuestion.title)}</h2>
      <p>${S.escapeHTML(activeQuestion.description)}</p>
      <form id="answerForm">
        <div class="answer-options" style="margin-top:18px">
          ${activeQuestion.options.map((option, index) => `<label class="answer-option"><input type="radio" name="answer" value="${index}" required><span class="option-letter">${String.fromCharCode(65 + index)}</span><span>${S.escapeHTML(option)}</span></label>`).join("")}
        </div>
        <button class="btn btn-primary btn-full" type="submit" id="submitBtn">Submit answer →</button>
      </form><div id="answerFeedback"></div>`;
    $("questionModal").classList.remove("hidden");
    $("answerForm").addEventListener("submit", submitMcq);
  }

  async function submitMcq(event) {
    event.preventDefault();
    const submit = $("submitBtn");
    submit.disabled = true;
    const picked = Number(new FormData(event.target).get("answer"));
    const response = await fetch("/api/attempts", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId: activeQuestion._id, selectedOption: picked, timeTaken: Math.round((Date.now() - questionStartTime) / 1000) })
    });
    const result = await response.json();
    if (!response.ok) {
      alert(result.message || "Unable to submit answer.");
      submit.disabled = false;
      return;
    }
    event.target.querySelectorAll("input").forEach((input) => input.disabled = true);
    submit.style.display = "none";
    $("answerFeedback").innerHTML = `
      <div class="feedback-box ${result.data.isCorrect ? "feedback-correct" : "feedback-incorrect"}" style="margin-top:18px">
        <h3>${result.data.isCorrect ? "Correct answer!" : "Not quite — added to Smart Revision"}</h3>
        ${!result.data.isCorrect ? `<p><b>Correct Answer:</b> ${String.fromCharCode(65 + result.data.correctAnswer)}. ${S.escapeHTML(activeQuestion.options[result.data.correctAnswer])}</p>` : ""}
        <p>${S.escapeHTML(result.data.explanation)}</p>
        <div class="feedback-actions" style="margin-top:16px">
          <button id="continueMcq" class="btn btn-primary">Continue practicing →</button>
          ${!result.data.isCorrect ? `<a class="text-link" href="revision.html">Open Smart Revision →</a>` : ""}
        </div>
      </div>`;
    $("continueMcq").addEventListener("click", () => {
      $("questionModal").classList.add("hidden");
      renderMcqs();
    });
  }

  $("codingTab").addEventListener("click", () => setMode("coding"));
  $("mcqTab").addEventListener("click", () => setMode("mcqs"));
  $("codingTopicFilter").addEventListener("change", () => {
    syncModeUrl("coding");
    renderCoding();
  });
  ["codingDifficultyFilter", "codingStatusFilter"].forEach((id) => $(id).addEventListener("change", renderCoding));
  $("codingSearchInput").addEventListener("input", () => {
    clearTimeout(codingDebounce);
    codingDebounce = setTimeout(renderCoding, 250);
  });
  ["topicFilter", "difficultyFilter", "statusFilter"].forEach((id) => $(id).addEventListener("change", renderMcqs));
  $("searchInput").addEventListener("input", () => {
    clearTimeout(mcqDebounce);
    mcqDebounce = setTimeout(renderMcqs, 250);
  });
  $("closeModal").addEventListener("click", () => $("questionModal").classList.add("hidden"));
  $("questionModal").addEventListener("click", (event) => {
    if (event.target.dataset.close) $("questionModal").classList.add("hidden");
  });

  const params = new URLSearchParams(location.search);
  setMode(params.get("mode") === "mcqs" ? "mcqs" : "coding", false);
  renderMcqs();
  loadCodingTopics().then((topics) => {
    const requestedTopic = params.get("topic");
    const selectedTopic = topics.find((topic) =>
      topic.toLowerCase() === requestedTopic?.toLowerCase()
    );
    if (selectedTopic) $("codingTopicFilter").value = selectedTopic;
    syncModeUrl(currentMode);
    return renderCoding();
  }).catch((error) => {
    $("codingQuestionList").innerHTML =
      `<div class="empty-state"><b>Could not load coding topics</b><p>${S.escapeHTML(error.message)}</p></div>`;
  });
})();
