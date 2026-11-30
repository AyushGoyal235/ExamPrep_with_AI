
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, ".env")
});

const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");

const authRoutes = require("./routes/authRoutes");
const { protect } = require("./middleware/authMiddleware");
const userDataRoutes = require("./routes/userDataRoutes");
const userRoutes = require("./routes/userRoutes");
const assessmentRoutes = require("./routes/assessmentRoutes");
const questionRoutes = require("./routes/questionRoutes");
const attemptRoutes = require("./routes/attemptRoutes");
const topicRoutes = require("./routes/topicRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const studyPlanRoutes = require("./routes/studyPlanRoutes");
const revisionRoutes = require("./routes/revisionRoutes");
const mentorRoutes = require("./routes/mentorRoutes");

const app = express();
const PORT = process.env.PORT || 5000;


// Environment Validation
if (!process.env.MONGODB_URI) {
  console.error("Missing MONGODB_URI in .env");
  process.exit(1);
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be set and contain at least 32 characters.");
  process.exit(1);
}


// Middleware
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());


// Frontend Static Files
app.use(express.static(path.join(__dirname, "../Frontend/public")));


// Protected Application
app.use(
  "/app",
  protect,
  express.static(path.join(__dirname, "../Frontend/app"))
);


// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/assessment", assessmentRoutes);
app.use("/api/questions", questionRoutes);
app.use("/api/attempts", attemptRoutes);
app.use("/api/user-data", userDataRoutes);
app.use("/api/topics", topicRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/study-plan", studyPlanRoutes);
app.use("/api/revision", revisionRoutes);
app.use("/api/ai", mentorRoutes);


// Protected Dashboard Redirect
app.get("/dashboard", protect, (req, res) => {
  res.redirect("/app/");
});


// Health Check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ExamPrepAI API is running"
  });
});


// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found"
  });
});


// =====================================
// RAM MONITORING
// =====================================

function checkMemoryUsage() {

  const memory = process.memoryUsage();

  const ramUsed = (memory.rss / 1024 / 1024).toFixed(2);

  const heapUsed = (memory.heapUsed / 1024 / 1024).toFixed(2);

  const heapTotal = (memory.heapTotal / 1024 / 1024).toFixed(2);

  const external = (memory.external / 1024 / 1024).toFixed(2);

  console.log("\n========== EXAMPREPAI RAM MONITOR ==========");

  console.log(`Total RAM Used (RSS): ${ramUsed} MB`);

  console.log(`JavaScript Heap Used: ${heapUsed} MB`);

  console.log(`JavaScript Heap Total: ${heapTotal} MB`);

  console.log(`External Memory: ${external} MB`);

  console.log("============================================\n");
}


// =====================================
// START SERVER
// =====================================

async function startServer() {

  try {

    // Connect MongoDB
    await mongoose.connect(process.env.MONGODB_URI);

    console.log("MongoDB connected successfully");


    // Start Express Server
    app.listen(PORT, () => {

      console.log(`ExamPrepAI server running on port ${PORT}`);

      console.log("RAM Monitoring Started");

      // First RAM reading
      checkMemoryUsage();

      // Check RAM every 60 seconds
      setInterval(checkMemoryUsage, 60000);

    });

  } catch (error) {

    console.error("Could not start server:", error.message);

    process.exit(1);

  }

}

startServer();
