(function () {
  const S = ExamStore;
  S.mountSidebar("setup");

  let isExistingOnboarded = false;
  let hasCompletedAssessment = false;

  const chips = document.querySelectorAll(".topic-chip");
  chips.forEach((chip) => {
    const input = chip.querySelector("input");
    chip.addEventListener("click", (e) => {
      // Toggle active class when clicked
      setTimeout(() => {
        chip.classList.toggle("active", input.checked);
      }, 0);
    });
  });

  // Load profile from authenticated backend API
  async function loadProfile() {
    try {
      const response = await fetch("/api/users/me", {
        credentials: "same-origin"
      });

      if (response.ok) {
        const result = await response.json();
        const user = result.data;

        if (user) {
          isExistingOnboarded = Boolean(user.isOnboarded);
          hasCompletedAssessment = Boolean(user.hasCompletedAssessment);

          if (user.name) document.getElementById("studentName").value = user.name;
          if (user.goal) document.getElementById("goal").value = user.goal;
          if (user.level) document.getElementById("level").value = user.level;
          if (user.dailyHours) document.getElementById("hours").value = String(user.dailyHours);
          if (user.preferredLanguage) document.getElementById("preferredLanguage").value = user.preferredLanguage;

          if (user.targetDate) {
            const dateStr = typeof user.targetDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(user.targetDate)
              ? user.targetDate.slice(0, 10)
              : new Date(user.targetDate).toISOString().split("T")[0];
            document.getElementById("targetDate").value = dateStr;
          }

          if (Array.isArray(user.studiedTopics)) {
            chips.forEach((chip) => {
              const input = chip.querySelector("input");
              if (user.studiedTopics.includes(input.value)) {
                input.checked = true;
                chip.classList.add("active");
              }
            });
          }

          // Adjust button label and instructions for existing students
          if (hasCompletedAssessment) {
            document.getElementById("btnText").textContent = "Save Changes";
            document.getElementById("setupHeading").textContent = "Update your learning goals";
            document.getElementById("setupSubtext").textContent =
              "Adjust your goals, target timeline, or available hours anytime. Your adaptive study plan will re-align automatically.";
          }
          return;
        }
      }
    } catch (err) {
      console.warn("Could not load profile from /api/users/me, falling back to local store:", err);
    }

    // Fallback to ExamStore
    const p = S.get().profile;
    if (p.name) document.getElementById("studentName").value = p.name;
    if (p.goal) document.getElementById("goal").value = p.goal;
    if (p.targetDate) document.getElementById("targetDate").value = p.targetDate;
    if (p.hours) document.getElementById("hours").value = String(p.hours);
    if (p.level) document.getElementById("level").value = p.level;
  }

  loadProfile();

  // Form submission handler
  document.getElementById("setupForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const submitBtn = document.getElementById("submitBtn");
    const saveMessage = document.getElementById("saveMessage");
    submitBtn.disabled = true;

    const name = document.getElementById("studentName").value.trim();
    const goal = document.getElementById("goal").value;
    const targetDate = document.getElementById("targetDate").value;
    const hours = Number(document.getElementById("hours").value);
    const level = document.getElementById("level").value;
    const preferredLanguage = document.getElementById("preferredLanguage").value;

    const studiedTopics = [];
    chips.forEach((chip) => {
      const input = chip.querySelector("input");
      if (input.checked) studiedTopics.push(input.value);
    });

    const payload = {
      name,
      goal,
      targetDate: targetDate || null,
      dailyHours: hours,
      level,
      preferredLanguage,
      studiedTopics,
      isOnboarded: true
    };

    try {
      const res = await fetch("/api/users/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Failed to save profile.");
      }

      saveMessage.textContent = "Saved successfully ✓";
      saveMessage.style.color = "var(--green)";

      // If student hasn't taken the diagnostic assessment, redirect to it!
      if (!hasCompletedAssessment) {
        saveMessage.textContent = "Profile saved! Redirecting to Diagnostic Assessment...";
        setTimeout(() => {
          window.location.href = "assessment.html";
        }, 800);
      } else {
        setTimeout(() => {
          saveMessage.textContent = "";
          submitBtn.disabled = false;
        }, 2000);
      }
    } catch (err) {
      console.error("Save profile error:", err);
      saveMessage.textContent = err.message || "Failed to save profile.";
      saveMessage.style.color = "#d93838";
      submitBtn.disabled = false;
    }
  });
})();
