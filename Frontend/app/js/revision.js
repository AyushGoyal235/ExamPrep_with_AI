(function () {
  const S = ExamStore;
  S.mountSidebar("revision");
  const $ = (id) => document.getElementById(id);

  async function loadRevision() {
    try {
      const response = await fetch("/api/revision", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Unable to load revision queue.");
      const result = await response.json();
      render(result.data);
    } catch (error) {
      $("revisionList").innerHTML =
        `<div class="empty-state"><b>Could not load revision</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }
  }

  function render(data) {
    const entries = [...data.due, ...data.upcoming];
    $("revisionTotal").textContent = entries.length;
    const weakTopics = Array.isArray(data.weakTopics) ? data.weakTopics : [];
    const weakContainer = $("revisionWeakTopics");
    if (weakContainer) {
      weakContainer.textContent = weakTopics.length
        ? `Weak topics: ${weakTopics.map((item) => `${item.topic} (${item.masteryScore}% mastery)`).join(", ")}`
        : "No weak topics identified yet.";
    }
    const completedContainer = $("completedRevisionList");
    completedContainer.innerHTML = data.completed.length
      ? data.completed
          .map((entry) => {
            const question = entry.questionId || {};
            return `<article class="revision-item">
            <div class="revision-item-icon">✓</div>
            <div class="revision-item-copy">
              <div class="question-card-top"><span class="topic-tag">${S.escapeHTML(entry.topic)}</span><span class="pill pill-purple">Completed</span></div>
              <h3>${S.escapeHTML(question.title || "Revision question")}</h3>
              <p>Last reviewed ${entry.lastReviewedAt ? new Date(entry.lastReviewedAt).toLocaleDateString() : "recently"}.</p>
            </div>
          </article>`;
          })
          .join("")
      : `<div class="empty-state compact-empty">Completed revisions will appear here.</div>`;

    if (!entries.length) {
      $("revisionList").innerHTML =
        `<div class="empty-state"><div class="empty-icon">✓</div><b>Your revision queue is clear</b><p>Incorrect answers will appear here automatically.</p><a class="btn btn-outline" href="practice.html">Practice DSA →</a></div>`;
      return;
    }

    $("revisionList").innerHTML = entries
      .map((entry) => {
        const question = entry.questionId || {};
        const dueLabel =
          entry.status === "overdue"
            ? "Overdue"
            : entry.status === "due"
              ? "Due"
              : "Upcoming";
        return `<article class="revision-item">
        <div class="revision-item-icon">↻</div>
        <div class="revision-item-copy">
          <div class="question-card-top"><span class="topic-tag">${S.escapeHTML(entry.topic)}</span><span class="difficulty difficulty-${entry.difficulty.toLowerCase()}">${dueLabel}</span></div>
          <h3>${S.escapeHTML(question.title || "Revision question")}</h3>
          <p>Review this question and mark it revised after another attempt.</p>
        </div>
        <div class="revision-actions">
          <button class="btn btn-outline btn-small" data-practice="${question._id || ""}">Practice</button>
          <button class="btn btn-primary btn-small" data-reviewed="${entry._id}">Mark revised ✓</button>
        </div>
      </article>`;
      })
      .join("");

    document.querySelectorAll("[data-practice]").forEach((button) => {
      button.addEventListener("click", () => {
        window.location.href = button.dataset.practice
          ? `practice.html?question=${encodeURIComponent(button.dataset.practice)}`
          : "practice.html";
      });
    });
    document.querySelectorAll("[data-reviewed]").forEach((button) => {
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const response = await fetch(
            `/api/revision/${encodeURIComponent(button.dataset.reviewed)}/revise`,
            {
              method: "PATCH",
              credentials: "same-origin",
            },
          );
          if (!response.ok)
            throw new Error("Unable to update this revision item.");
          await loadRevision();
        } catch (error) {
          alert(error.message);
          button.disabled = false;
        }
      });
    });
  }

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) loadRevision();
  });
  loadRevision();
})();
