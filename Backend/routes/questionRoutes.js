const express = require("express");
const mongoose = require("mongoose");
const { Question, Attempt } = require("../models");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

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
