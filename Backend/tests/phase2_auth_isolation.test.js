/**
 * Phase 2 Automated Test Suite:
 * - Authentication (Register & Signup aliases, Login, Logout)
 * - Cookie and Bearer token verification
 * - Invalid credentials & token handling
 * - User Profile APIs (GET & PUT /api/users/me)
 * - Strict Multi-User Data Isolation (Student A vs Student B)
 */

const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const express = require("express");
const cookieParser = require("cookie-parser");

const User = require("../models/User");
const authRoutes = require("../routes/authRoutes");
const userRoutes = require("../routes/userRoutes");
const userDataRoutes = require("../routes/userDataRoutes");

// Build test express app instance
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/user-data", userDataRoutes);

const TEST_PORT = 5055;
let server;

function makeRequest(method, urlPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      ...headers
    };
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
  console.log("RUNNING PHASE 2 AUTHENTICATION & ISOLATION TESTS");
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
    // 1. Connect DB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB for testing.");

    // Start server
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, "127.0.0.1", () => {
        console.log(`Test server running on port ${TEST_PORT}`);
        resolve();
      });
    });

    // Cleanup any prior test users
    const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const emailA = `test_student_a_phase2_${runId}@examprepai.edu`;
    const emailB = `test_student_b_phase2_${runId}@examprepai.edu`;

    // ----------------------------------------------------
    // TEST 1: Register via POST /api/auth/register (Student A)
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 1: Registration Endpoints ---");
    const regResA = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Student Alpha",
      email: emailA,
      password: "Password123!"
    });
    assert(regResA.status === 201, "POST /api/auth/register returns 201 Created");
    assert(regResA.data.success === true, "Response has success: true");
    assert(regResA.data.user.email === emailA, "Registered user email matches Student A");
    assert(regResA.data.user.name === "Student Alpha", "Registered user name matches Student A");
    const tokenA = regResA.data.token;
    assert(typeof tokenA === "string" && tokenA.length > 20, "Returned valid JWT token for Student A");

    // ----------------------------------------------------
    // TEST 2: Register via POST /api/auth/signup alias (Student B)
    // ----------------------------------------------------
    const regResB = await makeRequest("POST", "/api/auth/signup", {}, {
      name: "Student Beta",
      email: emailB,
      password: "Password456!"
    });
    assert(regResB.status === 201, "POST /api/auth/signup returns 201 Created (Backward Compatibility)");
    assert(regResB.data.user.email === emailB, "Registered user email matches Student B");
    const tokenB = regResB.data.token;
    assert(typeof tokenB === "string" && tokenB.length > 20, "Returned valid JWT token for Student B");

    // ----------------------------------------------------
    // TEST 3: Duplicate Registration & Validation
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 2: Validation & Error Handling ---");
    const dupRes = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Duplicate User",
      email: emailA,
      password: "Password123!"
    });
    assert(dupRes.status === 409, "Duplicate email registration rejected with HTTP 409");

    const shortPassRes = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Short Pass",
      email: "short_pass@example.com",
      password: "short"
    });
    assert(shortPassRes.status === 400, "Password < 8 chars rejected with HTTP 400");

    const invalidEmailRes = await makeRequest("POST", "/api/auth/register", {}, {
      name: "Bad Email",
      email: "not-an-email",
      password: "ValidPassword123!"
    });
    assert(invalidEmailRes.status === 400, "Invalid email rejected with HTTP 400");

    // ----------------------------------------------------
    // TEST 4: Login & Cookies
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 3: Authentication & Login ---");
    const loginResA = await makeRequest("POST", "/api/auth/login", {}, {
      email: emailA,
      password: "Password123!"
    });
    assert(loginResA.status === 200, "POST /api/auth/login returns 200 OK");
    const setCookieHeaders = loginResA.headers["set-cookie"];
    assert(Array.isArray(setCookieHeaders) && setCookieHeaders.some((c) => c.includes("token=")), "Login sets 'token' cookie");
    assert(setCookieHeaders.some((c) => c.toLowerCase().includes("httponly")), "'token' cookie is HttpOnly");

    const wrongPassRes = await makeRequest("POST", "/api/auth/login", {}, {
      email: emailA,
      password: "WrongPassword999!"
    });
    assert(wrongPassRes.status === 401, "Wrong password rejected with HTTP 401");

    const nonExistentRes = await makeRequest("POST", "/api/auth/login", {}, {
      email: "nonexistent_student@examprepai.edu",
      password: "Password123!"
    });
    assert(nonExistentRes.status === 401, "Non-existent user rejected with HTTP 401");

    // ----------------------------------------------------
    // TEST 5: Auth Middleware - Missing, Malformed, Expired Token
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 4: Auth Middleware & Token Handling ---");
    const noAuthRes = await makeRequest("GET", "/api/users/me");
    assert(noAuthRes.status === 401, "Request without token rejected with HTTP 401");

    const badTokenRes = await makeRequest("GET", "/api/users/me", {
      Authorization: "Bearer malformed.token.value"
    });
    assert(badTokenRes.status === 401, "Malformed Bearer token rejected with HTTP 401");

    // Generate deliberately expired token
    const expiredToken = jwt.sign(
      { userId: regResA.data.user.id },
      process.env.JWT_SECRET,
      { expiresIn: "-10s" }
    );
    const expiredRes = await makeRequest("GET", "/api/users/me", {
      Authorization: `Bearer ${expiredToken}`
    });
    assert(expiredRes.status === 401, "Expired token rejected with HTTP 401");
    assert(expiredRes.data.message.includes("Session expired"), "Error message specifies session expired");

    // ----------------------------------------------------
    // TEST 6: Dual Auth Support - Cookie vs Bearer
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 5: Dual Auth (Cookie & Bearer) ---");
    // Extract cookie from login response
    const rawCookie = setCookieHeaders.find((c) => c.startsWith("token=")).split(";")[0];
    const cookieMeRes = await makeRequest("GET", "/api/users/me", {
      Cookie: rawCookie
    });
    assert(cookieMeRes.status === 200, "Cookie-based auth successfully retrieves profile");
    assert(cookieMeRes.data.data.email === emailA, "Cookie auth identifies Student A");

    const bearerMeRes = await makeRequest("GET", "/api/users/me", {
      Authorization: `Bearer ${tokenB}`
    });
    assert(bearerMeRes.status === 200, "Bearer token auth successfully retrieves profile");
    assert(bearerMeRes.data.data.email === emailB, "Bearer auth identifies Student B");

    // ----------------------------------------------------
    // TEST 7: User Profile Updates & Tampering Prevention
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 6: Profile Updates & Tamper Resistance ---");
    const updateRes = await makeRequest("PUT", "/api/users/me", {
      Cookie: rawCookie
    }, {
      name: "Student Alpha Updated",
      goal: "Competitive programming",
      level: "Advanced",
      dailyHours: 4,
      preferredLanguage: "C++",
      studiedTopics: ["Arrays", "Dynamic Programming"],
      // Attempt forbidden tampering
      _id: "660000000000000000000000",
      email: "hacked_email@attacker.com"
    });
    assert(updateRes.status === 200, "PUT /api/users/me succeeds with 200 OK");
    assert(updateRes.data.data.name === "Student Alpha Updated", "Name updated correctly");
    assert(updateRes.data.data.goal === "Competitive programming", "Goal updated correctly");
    assert(updateRes.data.data.level === "Advanced", "Level updated correctly");
    assert(updateRes.data.data.dailyHours === 4, "Daily study hours updated correctly");
    assert(updateRes.data.data.preferredLanguage === "C++", "Preferred language updated correctly");
    assert(updateRes.data.data.studiedTopics.length === 2, "Studied topics updated correctly");

    // Verify in database that email and ID were NOT tampered
    const dbUserA = await User.findById(regResA.data.user.id);
    assert(dbUserA.email === emailA, "Email was PROTECTED and remains unchanged in database");
    assert(dbUserA._id.toString() === regResA.data.user.id, "User ID was PROTECTED and remains unchanged");

    // ----------------------------------------------------
    // TEST 8: Strict Multi-User Data Isolation
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 7: Strict Multi-User Data Isolation ---");
    // Student B requests profile using Token B
    const profileB = await makeRequest("GET", "/api/users/me", {
      Authorization: `Bearer ${tokenB}`
    });
    assert(profileB.data.data.name === "Student Beta", "Student B sees ONLY Student B's name");
    assert(profileB.data.data.email === emailB, "Student B sees ONLY Student B's email");
    assert(profileB.data.data.goal === "Placement preparation", "Student B goal was NOT altered by Student A's update");

    // Student A requests profile using Cookie
    const profileA = await makeRequest("GET", "/api/users/me", {
      Cookie: rawCookie
    });
    assert(profileA.data.data.name === "Student Alpha Updated", "Student A sees ONLY Student A's name");
    assert(profileA.data.data.email === emailA, "Student A sees ONLY Student A's email");

    // ----------------------------------------------------
    // TEST 9: Logout & Cookie Clearing
    // ----------------------------------------------------
    console.log("\n--- TEST GROUP 8: Logout ---");
    const logoutRes = await makeRequest("POST", "/api/auth/logout");
    assert(logoutRes.status === 200, "POST /api/auth/logout returns 200 OK");
    const logoutCookies = logoutRes.headers["set-cookie"];
    assert(Array.isArray(logoutCookies) && logoutCookies.some((c) => c.includes("token=;")), "Logout clears 'token' cookie (token=; Max-Age=0 or Expires in past)");

    // Clean up test data
    await User.deleteMany({ email: { $in: [emailA, emailB] } });
    console.log("\nTest accounts cleaned up cleanly.");

    console.log("==================================================");
    console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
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
