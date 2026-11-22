(function () {
  const S = ExamStore;
  S.mountSidebar("planner");
  const $ = (id) => document.getElementById(id);
  const today = new Date().toISOString().split("T")[0];
  let selectedPlanDate = today;
  let selectedPlanVersion = null;

  async function loadPlan(date = selectedPlanDate, versionIndex = null) {
    selectedPlanDate = date;
    selectedPlanVersion = versionIndex;
    try {
      const profileResponse = await fetch("/api/users/me", { credentials: "same-origin" });
      const profileResult = profileResponse.ok ? await profileResponse.json() : null;
      $("hoursSummary").textContent =
        (profileResult?.data?.dailyHours || 2) + " hrs";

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
      const container = $("leetcodeRecommendations");
      if (!container) return;
      try {
        const response = await fetch("/api/study-plan/leetcode/recommendations", {
          credentials: "same-origin"
        });
        if (!response.ok) throw new Error("Unable to load LeetCode recommendations.");
        const result = await response.json();
        const data = result.data;
        $("leetcodeSolvedCount").textContent = `${data.solvedCount} self-reported solved`;

        container.innerHTML = data.recommendations.length
          ? data.recommendations.map((problem) => `
              <article class="plan-task ${problem.status === "solved" ? "task-done" : ""}">
                <span class="plan-task-number">${problem.status === "solved" ? "✓" : "↗"}</span>
                <span class="plan-task-copy">
                  <b>${S.escapeHTML(problem.title)}</b>
                  <small>${S.escapeHTML(problem.topic)} · ${S.escapeHTML(problem.difficulty)}</small>
                </span>
                <span style="display:flex;gap:8px;align-items:center;">
                  <a class="btn btn-outline btn-small" href="${S.escapeHTML(problem.url)}" target="_blank" rel="noopener noreferrer">Open LeetCode</a>
                  ${problem.status === "solved"
                    ? `<button class="btn btn-small" data-leetcode-status="${S.escapeHTML(problem.slug)}" data-status="pending">Mark as Pending</button>`
                    : `<button class="btn btn-primary btn-small" data-leetcode-status="${S.escapeHTML(problem.slug)}" data-status="solved">Mark as Solved</button>`}
                </span>
              </article>
            `).join("")
          : `<div class="empty-state compact-empty">No recorded weak topics yet. Complete the Diagnostic Assessment to get topic-matched recommendations.</div>`;

        container.querySelectorAll("[data-leetcode-status]").forEach((button) => {
          button.addEventListener("click", async () => {
            button.disabled = true;
            try {
              const updateResponse = await fetch(`/api/study-plan/leetcode/${encodeURIComponent(button.dataset.leetcodeStatus)}/status`, {
                method: "PATCH",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: button.dataset.status })
              });
              if (!updateResponse.ok) throw new Error("Unable to update this problem's status.");
              await loadLeetCodeRecommendations();
            } catch (error) {
              alert(error.message);
              button.disabled = false;
            }
          });
        });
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
    if (plan?.dailyHours) $("hoursSummary").textContent = `${plan.dailyHours} hrs`;
    $("taskSummary").textContent = tasks.length;
    $("completedSummary").textContent = done;
    $("completionSummary").textContent = pct + "%";
    $("planDescription").textContent = tasks.length
      ? plan.archived
        ? `Read-only saved version ${plan.versionNumber} for ${selectedPlanDate}.`
        : `Plan for ${selectedPlanDate}, focused on weaker topics and mistakes.`
      : selectedPlanDate === today
        ? "Generate a plan to begin."
        : `There is no saved plan for ${selectedPlanDate}.`;

    if (!tasks.length) {
      $("planTasks").innerHTML =
        `<div class="empty-state"><div class="empty-icon">☷</div><b>${selectedPlanDate === today ? "Your personalized plan is ready" : "No tasks saved for this day"}</b><p>${selectedPlanDate === today ? "Generate tasks based on your current mastery and revision queue." : "Previous plans remain available in the history list."}</p>${selectedPlanDate === today ? `<button class="btn btn-primary" id="emptyGenerate">Generate my plan →</button>` : ""}</div>`;
      if (selectedPlanDate === today) $("emptyGenerate").addEventListener("click", generate);
      return;
    }

    $("planTasks").innerHTML = tasks.map((task, i) =>
      `<label class="plan-task ${task.done ? "task-done" : ""}">
        <input type="checkbox" data-task="${S.escapeHTML(task.id)}" ${task.done ? "checked" : ""} ${plan.archived ? "disabled" : ""}>
        <span class="plan-task-number">${String(i + 1).padStart(2, "0")}</span>
        <span class="plan-task-copy"><b>${S.escapeHTML(task.title)}</b><small>${S.escapeHTML(task.topic)} · ${task.minutes} minutes</small></span>
        <span class="task-status">${task.done ? "Completed" : "To do"}</span>
      </label>`
    ).join("");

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
    selectedPlanDate = today;
    selectedPlanVersion = null;
    const button = event?.currentTarget;
    if (button) button.disabled = true;
    try {
      const response = await fetch("/api/study-plan/generate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: today })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Unable to generate your study plan.");
      await loadPlan(today);
    } catch (error) {
      alert(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  }

  $("generatePlan").addEventListener("click", generate);
  loadPlan();
})();
