(function () {
  const S = ExamStore;
  S.mountSidebar("index");
  const $ = (id) => document.getElementById(id);

  async function render() {
    try {
      const response = await fetch("/api/dashboard", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load dashboard data.");
      const result = await response.json();
      const data = result.data;

      $("greeting").textContent = `Welcome back, ${data.profile.name || "there"} 👋`;
      if ($("sidebarName")) $("sidebarName").textContent = data.profile.name || "Loading...";
      if ($("sidebarAvatar")) $("sidebarAvatar").textContent = S.avatarInitials(data.profile.name);
      const weakest = data.weakestTopics[0] || null;
      $("heroText").textContent = weakest
        ? `You are preparing for ${data.profile.goal || "placement preparation"}. Focus on ${weakest} and keep today's goal realistic.`
        : "Complete the diagnostic assessment or practice questions to see personalized topics and next steps here.";
      $("heroReadiness").innerHTML = `${data.readiness}<span>%</span>`;
      $("heroProgress").style.width = data.readiness + "%";
      $("attemptedStat").textContent = data.questionsAttempted;
      $("accuracyStat").textContent = data.overallAccuracy === null ? "—" : data.overallAccuracy + "%";
      $("weakTopicStat").textContent = weakest || "Not assessed";
      $("planStat").textContent = data.planCompletion + "%";
      $("revisionCount").textContent = data.revisionCount;

      const colors = ["#7567e8", "#8d7ff0", "#a99ef5", "#bcb4f8", "#d0cbfb"];
      $("masteryBars").innerHTML = data.topicProgress.length
        ? data.topicProgress.map((row, i) =>
            `<div class="mastery-row">
              <div class="bar-label"><span>${S.escapeHTML(row.topic)}</span><b>${row.masteryScore}%</b></div>
              <div class="bar-track"><i style="width:${row.masteryScore}%;background:${colors[i % colors.length]}"></i></div>
            </div>`
          ).join("")
        : `<div class="empty-state compact-empty">Start practicing to build topic mastery.</div>`;

      $("todayTasks").innerHTML = data.todayTasks.length
        ? data.todayTasks.slice(0, 3).map((task, i) =>
            `<div class="today-task">
              <span class="task-check ${task.done ? "checked" : ""}">${task.done ? "✓" : String(i + 1).padStart(2, "0")}</span>
              <div><b>${S.escapeHTML(task.title)}</b><small>${S.escapeHTML(task.topic)} · ${task.minutes} min</small></div>
            </div>`
          ).join("")
        : `<div class="empty-state compact-empty"><b>No plan for today yet</b><p>Open the Study Planner to generate one from your current progress.</p></div>`;

      $("recentAttempts").innerHTML = data.recentActivity.length
        ? data.recentActivity.map((attempt) =>
            `<div class="recent-item">
              <span class="recent-icon ${attempt.correct ? "success" : "failure"}">${attempt.correct ? "✓" : "×"}</span>
              <div class="recent-info"><b>${S.escapeHTML(attempt.question)}</b><small>${S.escapeHTML(attempt.topic)} · ${S.escapeHTML(attempt.difficulty)}</small></div>
              <span class="result-pill ${attempt.correct ? "result-good" : "result-bad"}">${attempt.correct ? "Correct" : "Review"}</span>
            </div>`
          ).join("")
        : `<div class="empty-state"><div class="empty-icon">⌘</div><b>Your practice journey starts here</b><p>Attempt a question to see your progress appear.</p><a class="text-link" href="practice.html">Explore DSA questions →</a></div>`;
    } catch (error) {
      console.error("Dashboard loading failed:", error);
    }
  }

  render();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) render();
  });
})();
