/**
 * Phase 4 Automated Test Suite:
 * - Question Bank APIs (Listing, Detail, Topic/Difficulty Filters, Search, Pagination)
 * - Anti-Cheat Security: correctAnswer and explanation omitted before submission
 * - Practice Attempt Submission & Server-Side Correctness Calculation
 * - Attempt Persistence, Attempt Numbering, and Time Tracking
 * - Solved Status Annotation (isSolved)
 * - Revision Queue Integration (Incorrect attempts queued into RevisionQueue)
 * - Duplicate Revision Prevention (Idempotent per user & question)
 * - Strict Two-User Isolation (Student A vs Student B)
 * - Backward Compatibility (Assessment and Auth endpoints remain operational)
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
  Attempt,
  UserTopicProgress,
  RevisionQueue,
  Assessment
} = require("../models");
const authRoutes = require("../routes/authRoutes");
const userRoutes = require("../routes/userRoutes");
const questionRoutes = require("../routes/questionRoutes");
const attemptRoutes = require("../routes/attemptRoutes");
const assessmentRoutes = require("../routes/assessmentRoutes");
const userDataRoutes = require("../routes/userDataRoutes");

// Build test express app instance
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/questions", questionRoutes);
app.use("/api/attempts", attemptRoutes);
app.use("/api/assessment", assessmentRoutes);
app.use("/api/user-data", userDataRoutes);

const TEST_PORT = 5057;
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
  console.log("RUNNING PHASE 4 PRACTICE & QUESTION BANK TESTS");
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
    console.log("Connected to MongoDB for Phase 4 testing.");

    // Start server
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, "127.0.0.1", () => {
        console.log(`Test server running on port ${TEST_PORT}`);
        resolve();
      });
    });

    // Run-scoped identities prevent cleanup of unrelated records
    const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const emailA = `phase4_student_alpha_${runId}@examprepai.edu`;
    const emailB = `phase4_student_beta_${runId}@examprepai.edu`;

    // ----------------------------------------------------
    // TEST 1: Register Test Students (A and B)
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 1: Authentication & Setup ---");
    const regA = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Alpha Practice User",
      email: emailA,
      password: "Password123!"
    });
    assert(regA.status === 201, "Registered Student Alpha (201 Created)");
    const tokenA = regA.data.token;
    const userIdA = regA.data.user.id;

    const regB = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Beta Practice User",
      email: emailB,
      password: "Password456!"
    });
    assert(regB.status === 201, "Registered Student Beta (201 Created)");
    const tokenB = regB.data.token;
    const userIdB = regB.data.user.id;

    // ----------------------------------------------------
    // TEST 2: Question Listing & Anti-Cheat Security
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 2: Question Bank APIs & Security ---");
    const listRes = await makeRequest("GET", "/api/questions", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(listRes.status === 200, "GET /api/questions returns 200 OK");
    assert(listRes.data.total === 28, "Returns all 28 seeded questions");
    assert(Array.isArray(listRes.data.data), "Questions returned as array");

    // SECURITY CHECK: Verify correctAnswer is NOT leaked
    const hasLeakedAnswer = listRes.data.data.some((q) => q.correctAnswer !== undefined);
    const hasLeakedExplanation = listRes.data.data.some((q) => q.explanation !== undefined);
    assert(!hasLeakedAnswer, "SECURITY: correctAnswer is EXCLUDED from question list");
    assert(!hasLeakedExplanation, "SECURITY: explanation is EXCLUDED from question list");

    // Initial solved status check: none should be solved yet
    const anySolvedInitially = listRes.data.data.some((q) => q.isSolved === true);
    assert(!anySolvedInitially, "Initial state: no questions marked as isSolved");

    // ----------------------------------------------------
    // TEST 3: Filtering & Search
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 3: Filtering, Search & Pagination ---");
    // Topic filter
    const topicRes = await makeRequest("GET", "/api/questions?topic=Arrays", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(topicRes.status === 200, "GET /api/questions?topic=Arrays returns 200 OK");
    assert(topicRes.data.data.every((q) => q.topic === "Arrays"), "All returned questions have topic === Arrays");

    // Difficulty filter
    const diffRes = await makeRequest("GET", "/api/questions?difficulty=Hard", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(diffRes.status === 200, "GET /api/questions?difficulty=Hard returns 200 OK");
    assert(diffRes.data.data.every((q) => q.difficulty === "Hard"), "All returned questions have difficulty === Hard");

    // Search filter
    const searchRes = await makeRequest("GET", "/api/questions?search=rain", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(searchRes.status === 200, "GET /api/questions?search=rain returns 200 OK");
    assert(searchRes.data.data.some((q) => q.slug === "arrays-trapping-rain-water"), "Search finds 'Trapping Rain Water' question");

    // Pagination
    const pageRes = await makeRequest("GET", "/api/questions?limit=5&page=2", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(pageRes.status === 200, "Pagination returns 200 OK");
    assert(pageRes.data.count === 5, "Pagination page has exactly 5 items");
    assert(pageRes.data.page === 2, "Pagination response reflects page 2");

    // ----------------------------------------------------
    // TEST 4: Single Question Detail
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 4: Question Detail API ---");
    const sampleQ = listRes.data.data[0];
    const detailRes = await makeRequest("GET", `/api/questions/${sampleQ._id}`, {
      Authorization: `Bearer ${tokenA}`
    });
    assert(detailRes.status === 200, "GET /api/questions/:id returns 200 OK");
    assert(detailRes.data.data._id === sampleQ._id, "Detail question ID matches");
    assert(detailRes.data.data.correctAnswer === undefined, "SECURITY: correctAnswer EXCLUDED from single question detail");
    assert(detailRes.data.data.explanation === undefined, "SECURITY: explanation EXCLUDED from single question detail");

    // Invalid ObjectId check
    const badIdRes = await makeRequest("GET", "/api/questions/invalid-id-123", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(badIdRes.status === 400, "Invalid ObjectId returns HTTP 400");

    // ----------------------------------------------------
    // TEST 5: Unauthorized Access Protection
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 5: Unauthorized Protection ---");
    const unauthList = await makeRequest("GET", "/api/questions");
    assert(unauthList.status === 401, "Unauthenticated GET /api/questions rejected (401)");

    const unauthAttempt = await makeRequest("POST", "/api/attempts", {}, {
      questionId: sampleQ._id,
      selectedOption: 1
    });
    assert(unauthAttempt.status === 401, "Unauthenticated POST /api/attempts rejected (401)");

    // ----------------------------------------------------
    // TEST 6: Correct & Incorrect Answer Submissions (Student A)
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 6: Answer Submission & Scoring ---");
    // Fetch authoritative question from DB to know the true correct answer
    const dbQuestion = await Question.findById(sampleQ._id);
    const correctIdx = dbQuestion.correctAnswer;
    const incorrectIdx = (correctIdx + 1) % 4;

    // First attempt: INCORRECT answer
    const wrongAttemptRes = await makeRequest("POST", "/api/attempts", {
      Authorization: `Bearer ${tokenA}`
    }, {
      questionId: sampleQ._id,
      selectedOption: incorrectIdx,
      timeTaken: 35
    });
    assert(wrongAttemptRes.status === 201, "POST /api/attempts returns 201 Created");
    assert(wrongAttemptRes.data.data.isCorrect === false, "Incorrect answer detected by backend");
    assert(wrongAttemptRes.data.data.correctAnswer === correctIdx, "Correct answer revealed post-submission");
    assert(typeof wrongAttemptRes.data.data.explanation === "string", "Detailed explanation revealed post-submission");
    assert(wrongAttemptRes.data.data.attemptNumber === 1, "First attempt is numbered 1");
    assert(wrongAttemptRes.data.data.timeTaken === 35, "timeTaken recorded as 35s");

    // Verify UserTopicProgress recorded the incorrect attempt
    const topicProgWrong = await UserTopicProgress.findOne({ userId: userIdA, topic: dbQuestion.topic });
    assert(topicProgWrong.totalAttempts === 1, "UserTopicProgress totalAttempts incremented to 1");
    assert(topicProgWrong.wrong === 1, "UserTopicProgress wrong count incremented to 1");

    // Verify question was enqueued into RevisionQueue
    const revEntry = await RevisionQueue.findOne({ userId: userIdA, questionId: sampleQ._id });
    assert(revEntry !== null, "Incorrect question added to RevisionQueue");
    assert(revEntry.status === "due", "Revision status set to 'due'");
    assert(revEntry.revisionStage === 1, "Revision stage initialized to 1 (+1 day)");

    // Second attempt: INCORRECT answer again -> check duplicate revision prevention
    const wrongAttemptRes2 = await makeRequest("POST", "/api/attempts", {
      Authorization: `Bearer ${tokenA}`
    }, {
      questionId: sampleQ._id,
      selectedOption: incorrectIdx,
      timeTaken: 20
    });
    assert(wrongAttemptRes2.data.data.attemptNumber === 2, "Second attempt is numbered 2");
    const revCountAfterDup = await RevisionQueue.countDocuments({ userId: userIdA, questionId: sampleQ._id });
    assert(revCountAfterDup === 1, "Duplicate prevention: exactly 1 RevisionQueue record exists for this user/question");

    // Third attempt: CORRECT answer!
    const correctAttemptRes = await makeRequest("POST", "/api/attempts", {
      Authorization: `Bearer ${tokenA}`
    }, {
      questionId: sampleQ._id,
      selectedOption: correctIdx,
      timeTaken: 15
    });
    assert(correctAttemptRes.data.data.isCorrect === true, "Correct answer detected by backend");
    assert(correctAttemptRes.data.data.attemptNumber === 3, "Third attempt is numbered 3");

    // Verify RevisionQueue updated on correct answer (advances to stage 2)
    const revEntryAfterCorrect = await RevisionQueue.findOne({ userId: userIdA, questionId: sampleQ._id });
    assert(revEntryAfterCorrect.revisionStage === 2, "Revision stage advanced to 2 after correct re-attempt");
    assert(revEntryAfterCorrect.status === "upcoming", "Revision status updated to 'upcoming'");

    // ----------------------------------------------------
    // TEST 7: Solved Status Annotation
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 7: Solved Status Verification ---");
    const updatedListRes = await makeRequest("GET", "/api/questions", {
      Authorization: `Bearer ${tokenA}`
    });
    const updatedSample = updatedListRes.data.data.find((q) => q._id === sampleQ._id);
    assert(updatedSample.isSolved === true, "Sample question now marked isSolved: true for Student A");

    // Status filter: solved
    const solvedOnlyRes = await makeRequest("GET", "/api/questions?status=solved", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(solvedOnlyRes.data.data.some((q) => q._id === sampleQ._id), "Question appears in ?status=solved query");

    // ----------------------------------------------------
    // TEST 8: Attempts History API
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 8: Attempts History API ---");
    const attemptsHistRes = await makeRequest("GET", "/api/attempts", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(attemptsHistRes.status === 200, "GET /api/attempts returns 200 OK");
    assert(attemptsHistRes.data.total === 3, "Student A has 3 logged attempts");
    assert(attemptsHistRes.data.data[0].questionId !== null, "Attempt has populated question details");

    // ----------------------------------------------------
    // TEST 9: Strict Two-User Isolation
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 9: Strict Multi-User Isolation ---");
    // Student B requests the same question list
    const listResB = await makeRequest("GET", "/api/questions", {
      Authorization: `Bearer ${tokenB}`
    });
    const sampleForB = listResB.data.data.find((q) => q._id === sampleQ._id);
    assert(sampleForB.isSolved === false, "ISOLATION: Question is UN-SOLVED for Student B (Student A's attempts do not leak)");

    // Student B requests attempts history
    const attemptsHistB = await makeRequest("GET", "/api/attempts", {
      Authorization: `Bearer ${tokenB}`
    });
    assert(attemptsHistB.data.total === 0, "ISOLATION: Student B has 0 attempts in history");

    // Student B requests revision queue
    const revCountB = await RevisionQueue.countDocuments({ userId: userIdB });
    assert(revCountB === 0, "ISOLATION: Student B has 0 items in RevisionQueue");

    // ----------------------------------------------------
    // TEST 10: Backward Compatibility
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 10: Backward Compatibility Checks ---");
    // Assessment endpoint still works
    const assessQRes = await makeRequest("GET", "/api/assessment/questions", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(assessQRes.status === 200 && assessQRes.data.count === 15, "Diagnostic assessment questions remain intact (15 questions)");

    // Profile endpoint still works
    const profileRes = await makeRequest("GET", "/api/users/me", {
      Authorization: `Bearer ${tokenA}`
    });
    assert(profileRes.status === 200 && profileRes.data.data.email === emailA, "User profile API remains intact");

    // Clean up test data
    await Attempt.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await UserTopicProgress.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await RevisionQueue.deleteMany({ userId: { $in: [userIdA, userIdB] } });
    await User.deleteMany({ email: { $in: [emailA, emailB] } });
    console.log("\nCleaned up all test records.");

    console.log("==================================================");
    console.log(`PHASE 4 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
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
