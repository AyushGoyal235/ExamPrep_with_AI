(function () {
  const S = ExamStore;
  S.mountSidebar("planner");
  const $ = (id) => document.getElementById(id);
  const dateKey = (value) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "string") {
      const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
      if (match) {
        const parsed = new Date(`${match[1]}T00:00:00.000Z`);
        return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === match[1]
          ? match[1]
          : null;
      }
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  };
  const today = dateKey(new Date());
  let selectedPlanDate = today;
  let selectedPlanVersion = null;
  let currentProfile = null;
  const practiceUrl = (topic) =>
    `practice.html?mode=coding&topic=${encodeURIComponent(topic)}`;

  async function loadCurrentProfile() {
    const response = await fetch("/api/users/me", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Unable to load your saved My Goals profile.");
    const result = await response.json();
    if (!result.data) throw new Error("Your saved My Goals profile is unavailable.");
    currentProfile = result.data;
    $("hoursSummary").textContent = `${currentProfile.dailyHours} hrs`;
    $("generatePlan").title = currentProfile.targetDate ? "" : "Set a target date in My Goals first.";
    return currentProfile;
  }

  async function loadPlan(date = selectedPlanDate, versionIndex = null) {
    selectedPlanDate = date;
    selectedPlanVersion = versionIndex;
    $("hoursSummary").textContent = "Loading...";
    try {
      await loadCurrentProfile();

      const response = await fetch(`/api/study-plan?date=${encodeURIComponent(selectedPlanDate)}`, {
        credentials: "same-origin"
      });
      if (!response.ok) throw new Error("Unable to load this study plan.");
      const result = await response.json();
      await loadPlanHistory();
      await loadLeetCodeRecommendations();
      if (versionIndex !== null) {
        const version = result.data?.previousVersions?.[versionIndex];
        if (!version) throw new Error("This saved plan version is no longer available.");
        render({
          ...version,
          date: result.data.date,
          archived: true,
          versionNumber: versionIndex + 1
        });
      } else {
        render(result.data);
      }
    } catch (error) {
      $("planTasks").innerHTML =
        `<div class="empty-state"><b>Could not load the plan</b><p>${S.escapeHTML(error.message)}</p></div>`;
    }

    async function loadPlanHistory() {
      const container = $("planHistory");
      if (!container) return;
      try {
        const response = await fetch("/api/study-plan/history", { credentials: "same-origin" });
        if (!response.ok) throw new Error("Unable to load previous plans.");
        const result = await response.json();
        const plans = [];
        (result.data || []).forEach((plan) => {
          if (plan.date !== today) {
            plans.push({ date: plan.date, versionIndex: null, tasks: plan.tasks });
          }
          (plan.previousVersions || []).forEach((version, versionIndex) => {
            plans.push({
              date: plan.date,
              versionIndex,
              tasks: version.tasks,
              label: `Version ${versionIndex + 1}`
            });
          });
        });
        container.innerHTML = plans.length
          ? plans.map((plan) => {
              const completed = plan.tasks.filter((task) => task.done).length;
              const percent = plan.tasks.length ? Math.round((completed / plan.tasks.length) * 100) : 0;
              const isSelected = selectedPlanDate === plan.date && selectedPlanVersion === plan.versionIndex;
              const versionAttribute = plan.versionIndex === null ? "" : `data-plan-version="${plan.versionIndex}"`;
              return `<article class="plan-task ${isSelected ? "task-done" : ""}">
                <span class="plan-task-number">✓</span>
                <span class="plan-task-copy"><b>${S.escapeHTML(plan.date)}${plan.label ? ` · ${plan.label}` : ""}</b><small>${completed}/${plan.tasks.length} tasks completed · ${percent}%</small></span>
                <button class="btn btn-outline btn-small" type="button" data-plan-date="${S.escapeHTML(plan.date)}" ${versionAttribute}>
                  ${isSelected ? "Viewing" : "View plan"}
                </button>
              </article>`;
            }).join("")
          : `<div class="empty-state compact-empty">No previous plans yet.</div>`;
        container.querySelectorAll("[data-plan-date]").forEach((button) => {
          button.addEventListener("click", () => {
            const version = button.dataset.planVersion;
            loadPlan(button.dataset.planDate, version === undefined ? null : Number(version));
          });
        });
      } catch (error) {
        container.innerHTML =
          `<div class="empty-state compact-empty">${S.escapeHTML(error.message)}</div>`;
      }
    }

    async function loadLeetCodeRecommendations() {
      const container = $("weakTopics");
      if (!container) return;
      try {
        const response = await fetch("/api/study-plan/leetcode/recommendations", {
          credentials: "same-origin"
        });
        if (!response.ok) throw new Error("Unable to load LeetCode recommendations.");
        const result = await response.json();
        const data = result.data;

        const renderTopics = (topics, weak) => topics.length
          ? topics.map((item) => `
              <article class="plan-task topic-recommendation-group">
                <span class="plan-task-copy">
                  <b>${S.escapeHTML(item.topic)} <span class="solved-badge">${weak ? "Weak" : "Additional Practice"}</span></b>
                  <small>${S.escapeHTML([
                    item.masteryScore !== null ? `Mastery ${item.masteryScore}%` : null,
                    item.accuracy !== null ? `Accuracy ${item.accuracy}%` : null
                  ].filter(Boolean).join(" · "))}</small>
                </span>
                <a class="btn ${weak ? "btn-primary" : "btn-outline"} btn-small" href="${practiceUrl(item.topic)}">Practice Now</a>
              </article>
            `).join("")
          : "";

        container.innerHTML = renderTopics(data.weakTopics, true)
          || `<div class="empty-state compact-empty">No weak topics are supported by the current assessment, mastery, or coding-practice data.</div>`;
        $("additionalTopics").innerHTML = renderTopics(data.additionalTopics, false)
          || `<div class="empty-state compact-empty">No topics currently show partial understanding in the available assessment or coding-practice data.</div>`;
      } catch (error) {
        container.innerHTML =
          `<div class="empty-state compact-empty">${S.escapeHTML(error.message)}</div>`;
      }
    }
  }

  function render(plan) {
    const tasks = plan?.tasks || [];
    const done = tasks.filter((task) => task.done).length;
    const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    const plannedMinutes = tasks.reduce((sum, task) => sum + (Number(task.minutes) || 0), 0);
    const dailyBudgetMinutes = Math.round(Number(currentProfile.dailyHours) * 60);
    $("taskSummary").textContent = tasks.length;
    $("completedSummary").textContent = done;
    $("completionSummary").textContent = pct + "%";
    $("planDescription").textContent = tasks.length
      ? plan.archived
        ? `Read-only saved version ${plan.versionNumber} for ${selectedPlanDate}.`
        : `${selectedPlanDate === today ? "Today" : selectedPlanDate}: ${plannedMinutes} of ${dailyBudgetMinutes} available minutes · Focused on assessed needs and mistakes.`
      : selectedPlanDate === today
        ? currentProfile?.targetDate
          ? "No saved tasks for today. Generate a schedule using your saved goals."
          : "Set a target date in My Goals before generating a deadline-based schedule."
        : `There is no saved plan for ${selectedPlanDate}.`;

    if (!tasks.length) {
      $("planTasks").innerHTML =
        `<div class="empty-state"><div class="empty-icon">☷</div><b>${selectedPlanDate === today ? "Your personalized plan is ready" : "No tasks saved for this day"}</b><p>${selectedPlanDate === today ? currentProfile?.targetDate ? "Generate tasks within your saved deadline and daily study hours." : "Set your deadline and available time in My Goals to create a schedule." : "Previous plans remain available in the history list."}</p>${selectedPlanDate === today ? currentProfile?.targetDate ? `<button class="btn btn-primary" id="emptyGenerate">Generate my plan →</button>` : `<a class="btn btn-primary" href="setup.html">Open My Goals →</a>` : ""}</div>`;
      if (selectedPlanDate === today && currentProfile?.targetDate) $("emptyGenerate").addEventListener("click", generate);
      return;
    }

    $("planTasks").innerHTML = tasks.map((task, i) => {
      const questions = Array.isArray(task.leetcodeQuestions) && task.leetcodeQuestions.length
        ? task.leetcodeQuestions
        : task.leetcodeUrl
          ? [{ title: task.title, url: task.leetcodeUrl }]
          : [];
      return `<label class="plan-task plan-task-card ${task.done ? "task-done" : ""}">
        <input type="checkbox" data-task="${S.escapeHTML(task.id)}" ${task.done ? "checked" : ""} ${plan.archived ? "disabled" : ""}>
        <span class="plan-task-number">${String(i + 1).padStart(2, "0")}</span>
        <span class="plan-task-copy"><b>${S.escapeHTML(task.title)}</b><small>${S.escapeHTML(task.topic)} · ${task.minutes} minutes · Priority ${S.escapeHTML(task.priority || "medium")}</small><small>${S.escapeHTML(task.instructions || "")}</small>
          ${questions.length ? `<span class="plan-task-links" aria-label="LeetCode questions">${questions.map((question) => `<span class="plan-question-row"><span class="plan-question-title">${S.escapeHTML(question.title)}</span><a href="${S.escapeHTML(question.url)}" target="_blank" rel="noopener noreferrer">Open LeetCode ↗</a></span>`).join("")}</span>` : ""}
        </span>
        ${task.leetcodeUrl && !(task.leetcodeQuestions && task.leetcodeQuestions.length) ? `<a class="btn btn-outline btn-small" href="${S.escapeHTML(task.leetcodeUrl)}" target="_blank" rel="noopener noreferrer">Start / Continue</a>` : ""}
        <span class="task-status">${task.done ? "Completed" : "To do"}</span>
      </label>`;
    }).join("");

    document.querySelectorAll("[data-task]").forEach((checkbox) => {
      checkbox.addEventListener("change", async () => {
        try {
          const response = await fetch(`/api/study-plan/tasks/${encodeURIComponent(checkbox.dataset.task)}`, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ done: checkbox.checked, date: selectedPlanDate })
          });
          if (!response.ok) throw new Error("Unable to update this study task.");
          await loadPlan(selectedPlanDate);
        } catch (error) {
          alert(error.message);
          await loadPlan(selectedPlanDate);
        }
      });
    });
  }

  async function generate(event) {
    const button = event?.currentTarget;
    if (button) button.disabled = true;
    try {
      const profile = await loadCurrentProfile();
      const targetKey = dateKey(profile.targetDate);
      if (!targetKey) {
        alert("Set a target date in My Goals before generating your study plan.");
        return;
      }
      selectedPlanDate = today;
      selectedPlanVersion = null;
      const response = await fetch("/api/study-plan/generate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: today })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Unable to generate your study plan.");
      await loadPlan(result.data?.date || today);
    } catch (error) {
      alert(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  }

  $("generatePlan").addEventListener("click", generate);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) loadPlan();
  });
  loadPlan();
})();
