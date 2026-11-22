/**
 * Phase 3 Automated Test Suite:
 * - Personalized Onboarding (Profile setup & update)
 * - Assessment Question Bank Retrieval (Ensuring security: answers/explanations stripped)
 * - Diagnostic Assessment Submission & Server-Side Scoring
 * - Topic-Wise Mastery Baseline Calculation
 * - Enqueueing of Incorrect Answers into RevisionQueue
 * - User.isOnboarded and User.hasCompletedAssessment Flags
 * - Duplicate Submission Prevention
 * - Strict Multi-User Assessment Isolation (Student A vs Student B)
 */

const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const http = require("http");
const mongoose = require("mongoose");
const express = require("express");
const cookieParser = require("cookie-parser");

const {
  User,
  Question,
  Assessment,
  UserTopicProgress,
  Attempt,
  RevisionQueue
} = require("../models");
const authRoutes = require("../routes/authRoutes");
const userRoutes = require("../routes/userRoutes");
const assessmentRoutes = require("../routes/assessmentRoutes");
const userDataRoutes = require("../routes/userDataRoutes");

// Build test express app instance
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/assessment", assessmentRoutes);
app.use("/api/user-data", userDataRoutes);

const TEST_PORT = 5056;
let server;

function makeRequest(method, urlPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (postData) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(postData);
    }

    const options = {
      hostname: "127.0.0.1",
      port: TEST_PORT,
      path: urlPath,
      method: method,
      headers: reqHeaders
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch {
          json = data;
        }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data: json
        });
      });
    });

    req.on("error", (err) => reject(err));
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log("==================================================");
  console.log("RUNNING PHASE 3 ONBOARDING & ASSESSMENT TESTS");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB for Phase 3 testing.");

    // Start server
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, "127.0.0.1", () => {
        console.log(`Test server running on port ${TEST_PORT}`);
        resolve();
      });
    });

    // Run-scoped identities prevent cleanup of unrelated records
    const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const emailA = `phase3_student_alpha_${runId}@examprepai.edu`;
    const emailB = `phase3_student_beta_${runId}@examprepai.edu`;

    // ----------------------------------------------------
    // TEST 1: Register Student A & Student B
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 1: Register Test Students ---");
    const regA = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Alpha Candidate",
      email: emailA,
      password: "Password123!"
    });
    assert(regA.status === 201, "Registered Student Alpha (201 Created)");
    const tokenA = regA.data.token;
    const userIdA = regA.data.user.id;

    const regB = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Beta Candidate",
      email: emailB,
      password: "Password456!"
    });
    assert(regB.status === 201, "Registered Student Beta (201 Created)");
    const tokenB = regB.data.token;
    const userIdB = regB.data.user.id;

    // ----------------------------------------------------
    // TEST 2: Personalized Onboarding for Student A
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 2: Personalized Onboarding Flow ---");
    const onboardRes = await makeRequest("PUT", "/api/users/me", {
      Authorization: `Bearer ${tokenA}`
    }, {
      goal: "Placement preparation",
      level: "Intermediate",
      dailyHours: 3,
      targetDate: "2026-12-31",
      preferredLanguage: "Java",
      studiedTopics: ["Arrays", "Hashing", "Linked List"],
      isOnboarded: true
    });
    assert(onboardRes.status === 200, "Onboarding profile saved via PUT /api/users/me (200 OK)");
    assert(onboardRes.data.data.isOnboarded === true, "isOnboarded flag set to true");
    assert(onboardRes.data.data.dailyHours === 3, "dailyHours saved as 3");
    assert(onboardRes.data.data.preferredLanguage === "Java", "preferredLanguage saved as Java");
    assert(onboardRes.data.data.studiedTopics.length === 3, "3 studiedTopics saved");

    // ----------------------------------------------------
    // TEST 3: Diagnostic Assessment Question Bank Security
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 3: Assessment Questions Security ---");
    const qRes = await makeRequest("GET", "/api/assessment/questions", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(qRes.status === 200, "GET /api/assessment/questions returns 200 OK");
    assert(qRes.data.count === 15, "Returns exactly 15 assessment questions");
    assert(Array.isArray(qRes.data.data), "Questions returned as an array");

    // CRITICAL SECURITY ASSERTION: Verify correctAnswer & explanation are NOT in network payload!
    const leakedAnswers = qRes.data.data.some((q) => q.correctAnswer !== undefined);
    const leakedExplanations = qRes.data.data.some((q) => q.explanation !== undefined);
    assert(!leakedAnswers, "SECURITY: correctAnswer is completely excluded from client payload");
    assert(!leakedExplanations, "SECURITY: explanation is completely excluded before submission");

    const assessmentQuestions = qRes.data.data;

    // ----------------------------------------------------
    // TEST 4: Unauthorized Access to Assessment
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 4: Authorization Protection ---");
    const unauthQRes = await makeRequest("GET", "/api/assessment/questions");
    assert(unauthQRes.status === 401, "Unauthenticated GET /api/assessment/questions rejected (401)");

    const unauthSubRes = await makeRequest("POST", "/api/assessment/submit", {}, { answers: [] });
    assert(unauthSubRes.status === 401, "Unauthenticated POST /api/assessment/submit rejected (401)");

    // ----------------------------------------------------
    // TEST 5: Assessment Submission & Server-Side Scoring (Student A)
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 5: Assessment Evaluation & Scoring ---");
    // Query authoritative questions directly from DB to prepare test answers
    const dbQuestions = await Question.find({ isAssessmentQuestion: true });
    const authMap = new Map();
    dbQuestions.forEach((q) => authMap.set(q._id.toString(), q));

    // Construct submission: Student A answers first 11 correctly, remaining 4 incorrectly
    const answersA = assessmentQuestions.map((q, idx) => {
      const authQ = authMap.get(q._id.toString());
      const shouldBeCorrect = idx < 11;
      const selectedOption = shouldBeCorrect ? authQ.correctAnswer : (authQ.correctAnswer + 1) % 4;
      return {
        questionId: q._id,
        selectedOption,
        timeTaken: 15 + idx
      };
    });

    const submitResA = await makeRequest("POST", "/api/assessment/submit", {
      Authorization: `Bearer ${tokenA}`
    }, {
      answers: answersA
    });

    assert(submitResA.status === 201, "POST /api/assessment/submit returns 201 Created");
    assert(submitResA.data.data.totalQuestions === 15, "Total questions equals 15");
    assert(submitResA.data.data.score === 11, "Calculated score equals 11 / 15");
    assert(submitResA.data.data.accuracy === Math.round((11 / 15) * 100), "Calculated accuracy equals 73%");
    assert(Array.isArray(submitResA.data.data.topicWiseResults), "topicWiseResults is an array");
    assert(submitResA.data.data.topicWiseResults.length > 0, "topicWiseResults contains topic entries");
    assert(Array.isArray(submitResA.data.data.strongTopics), "strongTopics array returned");
    assert(Array.isArray(submitResA.data.data.weakTopics), "weakTopics array returned");

    // Verify detailedReview now reveals correct answers & explanations post-submission
    const reviewItems = submitResA.data.data.detailedReview;
    assert(reviewItems.length === 15, "detailedReview contains all 15 questions");
    assert(reviewItems.every((r) => r.explanation && r.explanation.length > 10), "Every review item has detailed explanation");
    assert(reviewItems.filter((r) => r.isCorrect).length === 11, "11 items marked isCorrect: true");
    assert(reviewItems.filter((r) => !r.isCorrect).length === 4, "4 items marked isCorrect: false");

    // ----------------------------------------------------
    // TEST 6: Database Persistence & User Flags
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 6: Database Persistence ---");
    const updatedUserA = await User.findById(userIdA);
    assert(updatedUserA.hasCompletedAssessment === true, "User.hasCompletedAssessment flag updated to true");

    const attemptsCountA = await Attempt.countDocuments({ userId: userIdA, source: "assessment" });
    assert(attemptsCountA === 15, "15 Attempt records created for Student A");

    const progressRecordsA = await UserTopicProgress.find({ userId: userIdA });
    assert(progressRecordsA.length > 0, "UserTopicProgress records generated for Student A");
    assert(progressRecordsA.every((p) => p.masteryScore >= 15 && p.masteryScore <= 100), "Mastery baseline scores initialized in valid range (15-100)");

    // Verify 4 incorrect answers were added to RevisionQueue
    const revisionCountA = await RevisionQueue.countDocuments({ userId: userIdA });
    assert(revisionCountA === 4, "Exactly 4 incorrect assessment questions queued for Smart Revision");

    // ----------------------------------------------------
    // TEST 7: Duplicate Submission Prevention
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 7: Duplicate Submission Prevention ---");
    const dupSubmitRes = await makeRequest("POST", "/api/assessment/submit", {
      Authorization: `Bearer ${tokenA}`
    }, {
      answers: answersA
    });
    assert(dupSubmitRes.status === 429, "Immediate duplicate submission rejected with HTTP 429");

    // ----------------------------------------------------
    // TEST 8: Strict Multi-User Assessment Isolation
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 8: Strict Multi-User Isolation ---");
    // Student B has not taken assessment yet
    const histResB_before = await makeRequest("GET", "/api/assessment/history", {
      Authorization: `Bearer ${tokenB}`
    });
    assert(histResB_before.status === 200, "Student B can query assessment history");
    assert(histResB_before.data.count === 0, "Student B has 0 assessments (cannot see Student A's assessment)");

    const histResA = await makeRequest("GET", "/api/assessment/history", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(histResA.data.count === 1, "Student A sees their 1 completed assessment");

    // Student B attempts all 15 questions correctly
    const answersB = assessmentQuestions.map((q) => {
      const authQ = authMap.get(q._id.toString());
      return {
        questionId: q._id,
        selectedOption: authQ.correctAnswer,
        timeTaken: 10
      };
    });

    const submitResB = await makeRequest("POST", "/api/assessment/submit", {
      Authorization: `Bearer ${tokenB}`
    }, {
      answers: answersB
    });
    assert(submitResB.status === 201, "Student B completes assessment (201 Created)");
    assert(submitResB.data.data.score === 15, "Student B score is 15 / 15");
    assert(submitResB.data.data.accuracy === 100, "Student B accuracy is 100%");

    // Verify Student B has 0 revision items because all answers were correct
    const revisionCountB = await RevisionQueue.countDocuments({ userId: userIdB });
    assert(revisionCountB === 0, "Student B has 0 items in RevisionQueue (100% correct)");

    // Verify Student A's revision count remains 4 (no pollution between students)
    const revisionCountA_after = await RevisionQueue.countDocuments({ userId: userIdA });
    assert(revisionCountA_after === 4, "Student A's revision queue isolated and preserved at 4");

    // Cleanup test users and test documents
    await Assessment.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await UserTopicProgress.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await Attempt.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await RevisionQueue.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await User.deleteMany({ email: { $in: [emailA, emailB] } });
    console.log("\nCleaned up all test documents.");

    console.log("==================================================");
    console.log(`PHASE 3 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    server.close();
    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    if (server) server.close();
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  }
}

runTests();
