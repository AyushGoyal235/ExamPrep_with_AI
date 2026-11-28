(function () {
  const S = ExamStore;
  S.mountSidebar("progress");
  const $ = (id) => document.getElementById(id);

  async function loadProgress() {
    try {
      const [dashboardResponse, topicResponse, attemptsResponse] = await Promise.all([
        fetch("/api/dashboard", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/topics/mastery", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/attempts?limit=20", { credentials: "same-origin", cache: "no-store" })
      ]);
      if (!dashboardResponse.ok || !topicResponse.ok || !attemptsResponse.ok) {
        throw new Error("Unable to load progress data.");
      }
      const dashboard = (await dashboardResponse.json()).data;
      const mastery = (await topicResponse.json()).data;
      const attempts = (await attemptsResponse.json()).data;
      render(dashboard, mastery, attempts);
    } catch (error) {
      $("progressTopicBars").innerHTML =
        `<div class="empty-state compact-empty">${S.escapeHTML(error.message)}</div>`;
    }
  }

  function render(dashboard, mastery, attempts) {
    const score = dashboard.readiness;
    $("readinessScore").textContent = score;
    $("gaugeRing").style.background =
      `conic-gradient(#7668e8 ${score * 3.6}deg,#eeecf8 0deg)`;
    $("masteryMetric").textContent = mastery.masteryAverage + "%";
    $("accuracyMetric").textContent = dashboard.overallAccuracy === null ? "—" : dashboard.overallAccuracy + "%";
    $("attemptMetric").textContent = dashboard.questionsAttempted;
    $("readinessLabel").textContent =
      score < 30 ? "Building foundations" : score < 60 ? "Making progress" : score < 80 ? "Growing confidence" : "Strong practice base";
    $("readinessDescription").textContent =
      score < 30
        ? "Start practicing regularly and strengthen your lowest-mastery topics."
        : "Keep improving topic mastery and revisit mistakes consistently.";

    const colors = ["#7567e8", "#8d7ff0", "#a99ef5", "#bcb4f8", "#d0cbfb"];
    $("progressTopicBars").innerHTML = mastery.topics.map((row, i) =>
      `<div class="progress-topic-row">
        <div class="progress-topic-head"><span>${S.escapeHTML(row.topic)}</span><b>${row.masteryScore}%</b></div>
        <div class="bar-track"><i style="width:${row.masteryScore}%;background:${colors[i % colors.length]}"></i></div>
        <small>${row.classification === "unassessed" ? "Not assessed yet" : `${row.classification === "weak" ? "Priority topic" : row.classification === "average" ? "Developing" : "Good momentum"} · ${row.accuracy}% accuracy`}</small>
      </div>`
    ).join("");

    const insights = mastery.recommendedTopic
      ? [
          { icon: "↗", title: `Prioritize ${mastery.recommendedTopic}`, text: "This is your lowest-mastery topic based on recorded practice.", href: "practice.html" },
          { icon: "↻", title: `${dashboard.revisionCount} questions to revisit`, text: "Review mistakes regularly.", href: "revision.html" },
          { icon: "⌘", title: "Keep practice consistent", text: "Small daily sessions improve accuracy.", href: "practice.html" }
        ]
      : [
          { icon: "⚡", title: "Complete the diagnostic assessment", text: "Your topic recommendations will appear after your first assessment.", href: "assessment.html" },
          { icon: "↻", title: "Revision queue is clear", text: "Incorrect answers will be added automatically.", href: "revision.html" },
          { icon: "⌘", title: "Explore DSA practice", text: "Choose a question to start recording topic progress.", href: "practice.html" }
        ];
    $("insightsList").innerHTML = insights.map((item) =>
      `<div class="insight-item"><span class="insight-icon">${item.icon}</span><div><b>${S.escapeHTML(item.title)}</b><p>${S.escapeHTML(item.text)}</p><a href="${item.href}" class="text-link">Open →</a></div></div>`
    ).join("");

    $("attemptHistory").innerHTML = attempts.length
      ? attempts.map((attempt) =>
          `<div class="recent-item">
            <span class="recent-icon ${attempt.correct ? "success" : "failure"}">${attempt.correct ? "✓" : "×"}</span>
            <div class="recent-info"><b>${S.escapeHTML(attempt.questionId?.title || "Practice question")}</b><small>${S.escapeHTML(attempt.topic)} · ${new Date(attempt.createdAt).toLocaleString()}</small></div>
            <span class="result-pill ${attempt.correct ? "result-good" : "result-bad"}">${attempt.correct ? "Correct" : "Review"}</span>
          </div>`
        ).join("")
      : `<div class="empty-state compact-empty">No attempts yet. Start a question in Practice DSA.</div>`;
  }

  const resetButton = $("resetDemo");
  if (resetButton) {
    resetButton.textContent = "Refresh";
    resetButton.addEventListener("click", loadProgress);
  }
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) loadProgress();
  });
  loadProgress();
})();
