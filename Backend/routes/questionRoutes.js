const express = require("express");
const mongoose = require("mongoose");
const { Question, Attempt } = require("../models");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

// Curated LeetCode coding bank. This is separate from MongoDB MCQs.
router.get("/leetcode/bank", protect, async (req, res) => {
  try {
    const bank = require("../data/leetcodeQuestionBank");
    const { LeetCodeProgress } = require("../models");
    const topic = typeof req.query.topic === "string" ? req.query.topic : "";
    const difficulty = typeof req.query.difficulty === "string" ? req.query.difficulty : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "all";

    let problems = bank.filter((problem) => {
      if (topic && topic !== "All topics" && problem.topic !== topic) return false;
      if (difficulty && difficulty !== "All levels" && problem.difficulty !== difficulty) return false;
      if (search && !`${problem.title} ${problem.topic}`.toLowerCase().includes(search)) return false;
      return true;
    });

    const progress = await LeetCodeProgress.find({ userId: req.user._id }).lean();
    const statusMap = new Map(progress.map((item) => [item.slug, item.status]));
    problems = problems
      .map((problem) => ({ ...problem, status: statusMap.get(problem.slug) || "pending" }))
      .filter((problem) => status === "all" || problem.status === status);

    return res.json({
      success: true,
      count: problems.length,
      total: problems.length,
      data: problems,
      topics: Array.from(new Set(bank.map((problem) => problem.topic))).sort()
    });
  } catch (error) {
    console.error("Fetch LeetCode bank error:", error);
    return res.status(500).json({ success: false, message: "Unable to load coding questions." });
  }
});

router.patch("/leetcode/:slug/status", protect, async (req, res) => {
  try {
    const bank = require("../data/leetcodeQuestionBank");
    const { LeetCodeProgress } = require("../models");
    const status = req.body.status;
    if (!["pending", "solved"].includes(status)) {
      return res.status(400).json({ success: false, message: "Status must be pending or solved." });
    }
    const problem = bank.find((item) => item.slug === req.params.slug);
    if (!problem) return res.status(404).json({ success: false, message: "LeetCode problem not found." });
    const record = await LeetCodeProgress.findOneAndUpdate(
      { userId: req.user._id, slug: problem.slug },
      { $set: { title: problem.title, topic: problem.topic, difficulty: problem.difficulty, url: problem.url, status } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.json({ success: true, data: record });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to update coding progress." });
  }
});

/**
 * GET /api/questions
 * Query parameters:
 *  - topic (string)
 *  - difficulty (Easy, Medium, Hard)
 *  - search (keyword in title/description)
 *  - status ('all', 'solved', 'unsolved')
 *  - page (default 1)
 *  - limit (default 20, max 100)
 *
 * SECURITY: Excludes correctAnswer and explanation to prevent answers leaking in practice listings.
 */
router.get("/", protect, async (req, res) => {
  try {
    const { topic, difficulty, search, status } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const query = {};

    // Filter by Topic
    if (topic && topic !== "All topics") {
      const validTopics = [
        "Arrays",
        "Strings",
        "Hashing",
        "Binary Search",
        "Linked List",
        "Trees",
        "Graphs",
        "Dynamic Programming"
      ];
      if (validTopics.includes(topic)) {
        query.topic = topic;
      }
    }

    // Filter by Difficulty
    if (difficulty && difficulty !== "All levels") {
      const validDiffs = ["Easy", "Medium", "Hard"];
      if (validDiffs.includes(difficulty)) {
        query.difficulty = difficulty;
      }
    }

    // Keyword Search
    if (search && typeof search === "string" && search.trim().length > 0) {
      const cleanSearch = search.trim();
      const escaped = cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { title: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
        { tags: { $in: [new RegExp(escaped, "i")] } }
      ];
    }

    // Resolve status against the authenticated student before pagination.
    if (status === "solved" || status === "unsolved") {
      const solvedQuestionIds = await Attempt.distinct("questionId", {
        userId: req.user._id,
        correct: true
      });

      query._id = status === "solved"
        ? { $in: solvedQuestionIds }
        : { $nin: solvedQuestionIds };
    }

    // Query questions
    const [totalCount, questions] = await Promise.all([
      Question.countDocuments(query),
      Question.find(query)
        .select("-correctAnswer -explanation")
        .sort({ difficulty: 1, topic: 1 })
        .skip(skip)
        .limit(limit)
        .lean()
    ]);

    // Find solved question IDs for the authenticated student
    const questionIds = questions.map((q) => q._id);
    const solvedAttempts = await Attempt.find({
      userId: req.user._id,
      questionId: { $in: questionIds },
      correct: true
    }).select("questionId").lean();

    const solvedSet = new Set(solvedAttempts.map((a) => a.questionId.toString()));

    // Annotate questions with solved status
    let annotatedQuestions = questions.map((q) => ({
      ...q,
      isSolved: solvedSet.has(q._id.toString())
    }));

    // Filter by status if requested ('solved' vs 'unsolved')
    if (status === "solved") {
      annotatedQuestions = annotatedQuestions.filter((q) => q.isSolved);
    } else if (status === "unsolved") {
      annotatedQuestions = annotatedQuestions.filter((q) => !q.isSolved);
    }

    return res.status(200).json({
      success: true,
      count: annotatedQuestions.length,
      total: totalCount,
      page,
      totalPages: Math.ceil(totalCount / limit) || 1,
      data: annotatedQuestions
    });
  } catch (error) {
    console.error("Fetch questions error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching questions."
    });
  }
});

/**
 * GET /api/questions/:id
 * Fetches a single question by its MongoDB ObjectId.
 * SECURITY: Excludes correctAnswer and explanation until student submits an answer via POST /api/attempts.
 */
router.get("/:id", protect, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid question ID format."
      });
    }

    const question = await Question.findById(id)
      .select("-correctAnswer -explanation")
      .lean();

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found."
      });
    }

    // Check if the user has previously solved this question
    const priorAttempt = await Attempt.findOne({
      userId: req.user._id,
      questionId: id,
      correct: true
    }).select("_id");

    const attemptsCount = await Attempt.countDocuments({
      userId: req.user._id,
      questionId: id
    });

    return res.status(200).json({
      success: true,
      data: {
        ...question,
        isSolved: Boolean(priorAttempt),
        attemptsCount
      }
    });
  } catch (error) {
    console.error("Fetch question detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching question details."
    });
  }
});

module.exports = router;
