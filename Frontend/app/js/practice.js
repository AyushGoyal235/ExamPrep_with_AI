(function () {
  const S = ExamStore;
  S.mountSidebar("practice");
  const $ = (id) => document.getElementById(id);
  let activeQuestion = null;
  let questionStartTime = Date.now();
  let mcqDebounce = null;
  let codingDebounce = null;
  let currentMode = "coding";
  const pageSize = 6;
  let codingPage = 1;
  let mcqPage = 1;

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

  function renderPagination(id, page, totalPages, onPageChange) {
    const container = $(id);
    if (totalPages <= 1) {
      container.innerHTML = "";
      container.hidden = true;
      return;
    }

    const visiblePages = new Set([1, totalPages]);
    for (
      let number = Math.max(2, page - 1);
      number <= Math.min(totalPages - 1, page + 1);
      number++
    ) {
      visiblePages.add(number);
    }
    const pages = Array.from(visiblePages).sort((a, b) => a - b);
    const pageButtons = [];
    pages.forEach((number, index) => {
      if (index > 0 && number - pages[index - 1] > 1) {
        pageButtons.push(
          `<span class="pagination-ellipsis" aria-hidden="true">…</span>`,
        );
      }
      pageButtons.push(`
        <button class="btn btn-outline btn-small pagination-button" type="button"
          data-page="${number}" aria-label="Page ${number}" ${number === page ? 'aria-current="page"' : ""}>
          ${number}
        </button>
      `);
    });

    container.hidden = false;
    container.innerHTML = `
      <button class="btn btn-outline btn-small pagination-button" type="button"
        data-page="${page - 1}" ${page === 1 ? "disabled" : ""}>Previous</button>
      ${pageButtons.join("")}
      <button class="btn btn-outline btn-small pagination-button" type="button"
        data-page="${page + 1}" ${page === totalPages ? "disabled" : ""}>Next</button>
    `;
    container.querySelectorAll("[data-page]").forEach((button) => {
      button.addEventListener("click", () =>
        onPageChange(Number(button.dataset.page)),
      );
    });
  }

  async function renderCoding() {
    const params = new URLSearchParams({
      topic: $("codingTopicFilter").value,
      difficulty: $("codingDifficultyFilter").value,
      status: $("codingStatusFilter").value,
      search: $("codingSearchInput").value.trim(),
    });
    $("codingPagination").innerHTML = "";
    $("codingPagination").hidden = true;
    $("codingQuestionList").innerHTML =
      `<div class="empty-state"><p>Loading coding questions...</p></div>`;
    try {
      const response = await fetch(`/api/questions/leetcode/bank?${params}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || "Unable to load coding questions.");
      $("codingQuestionCount").textContent = `${result.total} questions`;

      const questions = result.data;
      const totalPages = Math.ceil(questions.length / pageSize);
      codingPage = Math.min(codingPage, totalPages || 1);
      renderPagination("codingPagination", codingPage, totalPages, (page) => {
        codingPage = page;
        renderCoding();
      });

      if (!questions.length) {
        codingPage = 1;
        $("codingQuestionList").innerHTML =
          `<div class="empty-state"><b>No coding questions match these filters</b></div>`;
        return;
      }
      const pageQuestions = questions.slice(
        (codingPage - 1) * pageSize,
        codingPage * pageSize,
      );
      $("codingQuestionList").innerHTML = pageQuestions
        .map(
          (problem) => `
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
      `,
        )
        .join("");

      document.querySelectorAll("[data-coding-slug]").forEach((button) => {
        button.addEventListener("click", async () => {
          button.disabled = true;
          const update = await fetch(
            `/api/questions/leetcode/${encodeURIComponent(button.dataset.codingSlug)}/status`,
            {
              method: "PATCH",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: button.dataset.codingStatus }),
            },
          );
          if (update.ok) renderCoding();
          else button.disabled = false;
        });
      });
    } catch (error) {
      $("codingPagination").innerHTML = "";
      $("codingPagination").hidden = true;
      $("codingQuestionList").innerHTML =
        `<div class="empty-state"><b>Could not load coding questions</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }
  }

  async function loadCodingTopics() {
    const response = await fetch("/api/questions/leetcode/bank", {
      credentials: "same-origin",
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.message || "Unable to load coding topics.");
    if (!Array.isArray(result.topics))
      throw new Error("The coding topic list is unavailable.");
    result.topics.forEach((topic) => {
      const option = document.createElement("option");
      option.textContent = topic;
      $("codingTopicFilter").appendChild(option);
    });
    return result.topics;
  }

  async function renderMcqs() {
    const params = new URLSearchParams();
    params.set("page", String(mcqPage));
    params.set("limit", String(pageSize));
    if ($("topicFilter").value !== "All topics")
      params.set("topic", $("topicFilter").value);
    if ($("difficultyFilter").value !== "All levels")
      params.set("difficulty", $("difficultyFilter").value);
    if ($("statusFilter").value !== "all")
      params.set("status", $("statusFilter").value);
    if ($("searchInput").value.trim())
      params.set("search", $("searchInput").value.trim());
    $("mcqPagination").innerHTML = "";
    $("mcqPagination").hidden = true;
    $("questionList").innerHTML =
      `<div class="empty-state"><p>Loading concept MCQs...</p></div>`;
    try {
      const response = await fetch(`/api/questions?${params}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || "Unable to load MCQs.");
      const totalCount = Number(result.total) || 0;
      $("questionCount").textContent = `${totalCount} questions`;
      const totalPages = Math.max(
        1,
        Number(result.totalPages) || Math.ceil(totalCount / pageSize),
      );
      if (totalCount > 0 && mcqPage > totalPages) {
        mcqPage = totalPages;
        return renderMcqs();
      }
      if (totalCount === 0) mcqPage = 1;
      renderPagination(
        "mcqPagination",
        mcqPage,
        totalCount > 0 ? totalPages : 0,
        (page) => {
          mcqPage = page;
          renderMcqs();
        },
      );
      if (!result.data.length) {
        $("questionList").innerHTML =
          `<div class="empty-state"><b>No MCQs match these filters</b></div>`;
        return;
      }
      $("questionList").innerHTML = result.data
        .map(
          (q) => `
        <button class="question-card" data-mcq-id="${q._id}">
          <div class="question-card-top">
            <div style="display:flex;gap:8px;align-items:center;"><span class="topic-tag">${S.escapeHTML(q.topic)}</span><span class="difficulty difficulty-${q.difficulty.toLowerCase()}">${q.difficulty}</span></div>
            ${q.isSolved ? `<span class="solved-badge">✓ Solved</span>` : ""}
          </div>
          <h3>${S.escapeHTML(q.title)}</h3>
          <p>${S.escapeHTML(q.description)}</p>
        </button>
      `,
        )
        .join("");
      document
        .querySelectorAll("[data-mcq-id]")
        .forEach((card) =>
          card.addEventListener("click", () => openMcq(card.dataset.mcqId)),
        );
    } catch (error) {
      $("mcqPagination").innerHTML = "";
      $("mcqPagination").hidden = true;
      $("questionList").innerHTML =
        `<div class="empty-state"><b>Could not load MCQs</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }
  }

  async function openMcq(id) {
    const response = await fetch(`/api/questions/${id}`, {
      credentials: "same-origin",
    });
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
      body: JSON.stringify({
        questionId: activeQuestion._id,
        selectedOption: picked,
        timeTaken: Math.round((Date.now() - questionStartTime) / 1000),
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      alert(result.message || "Unable to submit answer.");
      submit.disabled = false;
      return;
    }
    event.target
      .querySelectorAll("input")
      .forEach((input) => (input.disabled = true));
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
    codingPage = 1;
    syncModeUrl("coding");
    renderCoding();
  });
  ["codingDifficultyFilter", "codingStatusFilter"].forEach((id) =>
    $(id).addEventListener("change", () => {
      codingPage = 1;
      renderCoding();
    }),
  );
  $("codingSearchInput").addEventListener("input", () => {
    codingPage = 1;
    clearTimeout(codingDebounce);
    codingDebounce = setTimeout(renderCoding, 250);
  });
  ["topicFilter", "difficultyFilter", "statusFilter"].forEach((id) =>
    $(id).addEventListener("change", () => {
      mcqPage = 1;
      renderMcqs();
    }),
  );
  $("searchInput").addEventListener("input", () => {
    mcqPage = 1;
    clearTimeout(mcqDebounce);
    mcqDebounce = setTimeout(renderMcqs, 250);
  });
  $("closeModal").addEventListener("click", () =>
    $("questionModal").classList.add("hidden"),
  );
  $("questionModal").addEventListener("click", (event) => {
    if (event.target.dataset.close) $("questionModal").classList.add("hidden");
  });

  const params = new URLSearchParams(location.search);
  setMode(params.get("mode") === "mcqs" ? "mcqs" : "coding", false);
  renderMcqs();
  loadCodingTopics()
    .then((topics) => {
      const requestedTopic = params.get("topic");
      const selectedTopic = topics.find(
        (topic) => topic.toLowerCase() === requestedTopic?.toLowerCase(),
      );
      if (selectedTopic) $("codingTopicFilter").value = selectedTopic;
      syncModeUrl(currentMode);
      return renderCoding();
    })
    .catch((error) => {
      $("codingQuestionList").innerHTML =
        `<div class="empty-state"><b>Could not load coding topics</b><p>${S.escapeHTML(error.message)}</p></div>`;
    });
})();
