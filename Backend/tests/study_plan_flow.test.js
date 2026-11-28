const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const authRoutes = require("../routes/authRoutes");
const userRoutes = require("../routes/userRoutes");
const studyPlanRoutes = require("../routes/studyPlanRoutes");
const { StudyPlan, User, UserTopicProgress } = require("../models");
const leetCodeBank = require("../data/leetcodeQuestionBank");
const { normalizeTopicName } = require("../utils/topicProgress");

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/study-plan", studyPlanRoutes);

let server;
let passed = 0;
let failed = 0;
const testEmails = [];
const testUserIds = [];

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

function request(method, port, urlPath, token, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: urlPath,
      method,
      headers
    }, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          reject(new Error(`Invalid JSON response from ${urlPath}`));
        }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function createStudent(port, label) {
  const email = `planner_${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@examprepai.test`;
  testEmails.push(email);
  const response = await request("POST", port, "/api/auth/register", null, {
    name: `Planner ${label}`,
    email,
    password: "PlannerTest123"
  });
  assert(response.status === 201, `${label} test student registered`);
  const token = response.data.token;
  const profile = await request("GET", port, "/api/users/me", token);
  assert(profile.status === 200, `${label} authenticated profile loaded`);
  testUserIds.push(profile.data.data.id);
  return { token, userId: profile.data.data.id };
}

async function saveProfile(port, token, targetDate, dailyHours) {
  return request("PUT", port, "/api/users/me", token, {
    goal: "Placement preparation",
    level: "Beginner",
    dailyHours,
    targetDate,
    preferredLanguage: "Java",
    studiedTopics: ["Arrays"],
    isOnboarded: true
  });
}

async function run() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    throw new Error("Backend/.env must provide MONGODB_URI and JWT_SECRET for this integration test.");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  const studentA = await createStudent(port, "alpha");
  const studentB = await createStudent(port, "beta");
  const today = new Date().toISOString().slice(0, 10);
  const targetDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  console.log("\n--- Target-date validation and profile persistence ---");
  const missingTarget = await request("POST", port, "/api/study-plan/generate", studentA.token, {});
  assert(
    missingTarget.status === 400 && missingTarget.data.code === "DEADLINE_REQUIRED",
    "Missing target date is rejected as missing"
  );

  const pastTarget = await saveProfile(port, studentA.token, "2000-01-01", 1);
  assert(pastTarget.status === 200, "Past date can be saved as a profile value");
  const expiredGeneration = await request("POST", port, "/api/study-plan/generate", studentA.token, {});
  assert(
    expiredGeneration.status === 400 && expiredGeneration.data.code === "TARGET_DATE_PASSED",
    "Saved past target date receives distinct expired-date validation"
  );

  const savedA = await saveProfile(port, studentA.token, targetDate, 1);
  const loadedA = await request("GET", port, "/api/users/me", studentA.token);
  const storedA = await User.findById(studentA.userId).select("targetDate").lean();
  assert(savedA.status === 200, "Date-only target and one daily hour saved through profile API");
  assert(
    loadedA.data.data.targetDate.slice(0, 10) === targetDate,
    "Authenticated profile returns the saved date-only calendar day"
  );
  assert(
    storedA.targetDate.toISOString().slice(0, 10) === targetDate,
    "MongoDB stores the exact date-only target calendar day"
  );
  await UserTopicProgress.create({
    userId: studentA.userId,
    topic: "Arrays",
    masteryScore: 20,
    accuracy: 10,
    totalAttempts: 1,
    correct: 0,
    wrong: 1
  });

  console.log("\n--- Generation, persistence, task completion, and history ---");
  const generatedA = await request("POST", port, "/api/study-plan/generate", studentA.token, {});
  const planA = generatedA.data.data;
  assert(generatedA.status === 201 && Boolean(planA?._id), "Future saved target generates and persists a plan");
  assert(generatedA.data.meta.dailyHours === 1, "Generation uses the saved one-hour daily budget");
  assert(
    generatedA.data.meta.tasksPerDay === 5 && planA?.tasks?.length === 5,
    "Today's generated plan contains exactly five ordered tasks"
  );
  const generatedPlansA = await StudyPlan.find({
    userId: studentA.userId,
    date: { $gte: today, $lte: targetDate }
  }).lean();
  const generatedTasksA = generatedPlansA.flatMap((plan) => plan.tasks);
  const planFocusTopics = new Set([
    ...(generatedA.data.meta.weakTopics || []),
    ...(generatedA.data.meta.additionalPracticeTopics || [])
  ].map(normalizeTopicName));
  const validCuratedQuestion = (question, task) =>
    question.difficulty === "Easy"
      && planFocusTopics.has(normalizeTopicName(task.topic))
      && leetCodeBank.some((curated) =>
        curated.slug === question.slug
          && curated.title === question.title
          && curated.url === question.url
          && curated.difficulty === "Easy"
          && normalizeTopicName(curated.topic) === normalizeTopicName(task.topic)
      );
  const validDailyStructure = (plan) => {
    const tasks = plan.tasks;
    const firstQuestions = tasks[0].leetcodeQuestions || [];
    const secondQuestions = tasks[1].leetcodeQuestions || [];
    return tasks[0].title === "LeetCode Question 1"
      && tasks[1].title === "LeetCode Question 2"
      && tasks[0].type === "challenge"
      && tasks[1].type === "challenge"
      && tasks[0].difficulty === "Easy"
      && tasks[1].difficulty === "Easy"
      && firstQuestions.length === 1
      && secondQuestions.length === 1
      && firstQuestions[0].slug !== secondQuestions[0].slug
      && validCuratedQuestion(firstQuestions[0], tasks[0])
      && validCuratedQuestion(secondQuestions[0], tasks[1])
      && tasks[2].type === "revision"
      && !(tasks[2].leetcodeQuestions || []).length
      && !(tasks[2].leetcodeUrl || "")
      && tasks[3].type === "concept"
      && !(tasks[3].leetcodeQuestions || []).length
      && !(tasks[3].leetcodeUrl || "")
      && tasks[4].type === "summary"
      && !(tasks[4].leetcodeQuestions || []).length
      && !(tasks[4].leetcodeUrl || "")
      && tasks.reduce((sum, task) => sum + task.minutes, 0) <= 60;
  };
  assert(
    generatedPlansA.length === generatedA.data.meta.availableDays
      && generatedPlansA.every((plan) => plan.tasks.length === 5),
    "Every scheduled day through the target date contains exactly five tasks"
  );
  assert(
    generatedPlansA.every(validDailyStructure),
    "Each day has exactly two distinct Easy questions followed by three link-free tasks within budget"
  );

  if (planA?.tasks?.length) {
    for (const task of planA.tasks) {
      await request("PATCH", port, `/api/study-plan/tasks/${encodeURIComponent(task.id)}`, studentA.token, {
        done: true,
        date: today
      });
    }
    const refreshedA = await request("GET", port, `/api/study-plan?date=${today}`, studentA.token);
    const persistedPlan = refreshedA.data.data;
    const completedCount = persistedPlan.tasks.filter((task) => task.done).length;
    const completionPercent = Math.round((completedCount / persistedPlan.tasks.length) * 100);
    assert(
      persistedPlan.tasks.length === planA.tasks.length && completionPercent === 100 && persistedPlan.completed,
      "Refresh preserves generated tasks and all task-completion updates"
    );

    const regeneratedA = await request("POST", port, "/api/study-plan/generate", studentA.token, {});
    assert(
      regeneratedA.status === 201
        && regeneratedA.data.data.previousVersions.length > 0
        && regeneratedA.data.data.previousVersions[0].tasks.length === planA.tasks.length,
      "Regeneration archives the previous plan instead of deleting its history"
    );
  }

  console.log("\n--- ISO target, different hours, and user isolation ---");
  const isoTarget = `${targetDate}T00:00:00.000Z`;
  const savedB = await saveProfile(port, studentB.token, isoTarget, 4);
  const loadedB = await request("GET", port, "/api/users/me", studentB.token);
  assert(savedB.status === 200, "ISO target and four daily hours saved through profile API");
  assert(
    loadedB.data.data.targetDate.slice(0, 10) === targetDate,
    "Authenticated profile preserves the ISO target calendar day"
  );
  await UserTopicProgress.create({
    userId: studentB.userId,
    topic: "Graphs",
    masteryScore: 25,
    accuracy: 20,
    totalAttempts: 1,
    correct: 0,
    wrong: 1
  });
  const generatedB = await request("POST", port, "/api/study-plan/generate", studentB.token, {});
  assert(
    generatedB.status === 201 && generatedB.data.meta.dailyHours === 4,
    "Second user generation uses their own four-hour budget"
  );
  assert(
    generatedB.data.data.userId === studentB.userId,
    "Generated plan is owned by the authenticated second user"
  );
  const generatedPlansB = await StudyPlan.find({
    userId: studentB.userId,
    date: { $gte: today, $lte: targetDate }
  }).lean();
  assert(
    generatedPlansB.length > 0 && generatedPlansB.every((plan) =>
      plan.tasks.length === 5 && plan.tasks.reduce((sum, task) => sum + task.minutes, 0) <= 240
    ),
    "Four-hour daily schedules contain exactly five tasks within the time budget"
  );
  const hiddenAPlan = await request("GET", port, `/api/study-plan?date=${today}`, studentB.token);
  assert(hiddenAPlan.data.data?._id === generatedB.data.data._id, "Second user cannot read the first user's plan");
  const historyB = await request("GET", port, "/api/study-plan/history", studentB.token);
  const historyIds = (historyB.data.data || []).map((plan) => plan._id);
  assert(
    historyIds.includes(generatedB.data.data._id)
      && historyB.data.data.every((plan) => plan.userId === studentB.userId),
    "Study-plan history is scoped to the authenticated user"
  );
}

run()
  .catch((error) => {
    console.error("Study Planner integration test error:", error);
    failed++;
  })
  .finally(async () => {
    if (testUserIds.length) {
      await StudyPlan.deleteMany({ userId: { $in: testUserIds } });
      await UserTopicProgress.deleteMany({ userId: { $in: testUserIds } });
    }
    if (testEmails.length) {
      await mongoose.model("User").deleteMany({ email: { $in: testEmails } });
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState) await mongoose.disconnect();
    console.log(`\nSTUDY PLANNER TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    process.exitCode = failed > 0 ? 1 : 0;
  });
