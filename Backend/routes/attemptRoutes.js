const express = require("express");
const mongoose = require("mongoose");
const { Attempt, Question, UserTopicProgress, RevisionQueue } = require("../models");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

/**
 * POST /api/attempts
 * Records a practice attempt for the authenticated student.
 * SECURITY: Evaluates answer correctness on the server against Question.correctAnswer.
 */
router.post("/", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const { questionId, selectedOption, timeTaken } = req.body;

    if (!questionId || !mongoose.Types.ObjectId.isValid(questionId)) {
      return res.status(400).json({
        success: false,
        message: "Valid question ID is required."
      });
    }

    const optionNum = Number(selectedOption);
    if (!Number.isInteger(optionNum) || optionNum < 0 || optionNum > 3) {
      return res.status(400).json({
        success: false,
        message: "Selected option must be a valid index between 0 and 3."
      });
    }

    // Fetch authoritative question
    const question = await Question.findById(questionId);
    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found."
      });
    }

    // Server-side correctness evaluation
    const isCorrect = optionNum === question.correctAnswer;
    const numericTimeTaken = Number(timeTaken);
    const safeTimeTaken = Number.isFinite(numericTimeTaken)
      ? Math.max(0, numericTimeTaken)
      : 0;

    // Compute attempt number for this student on this question
    const priorAttemptsCount = await Attempt.countDocuments({
      userId,
      questionId: question._id
    });
    const attemptNumber = priorAttemptsCount + 1;

    // Create attempt record
    const attempt = await Attempt.create({
      userId,
      questionId: question._id,
      correct: isCorrect,
      selectedOption: optionNum,
      timeTaken: safeTimeTaken,
      attemptNumber,
      topic: question.topic,
      difficulty: question.difficulty,
      source: "practice"
    });
    const firstCorrectSolve = isCorrect
      ? await Attempt.countDocuments({
          userId,
          questionId: question._id,
          correct: true
        }) === 1
      : false;

    // Update additive topic counters atomically.
    await UserTopicProgress.findOneAndUpdate(
      { userId, topic: question.topic },
      {
        $inc: {
          totalAttempts: 1,
          totalSolved: firstCorrectSolve ? 1 : 0,
          correct: isCorrect ? 1 : 0,
          wrong: isCorrect ? 0 : 1
        },
        $set: {
          lastPracticed: new Date()
        }
      },
      { upsert: true, new: true }
    );

    const existingProgress = await UserTopicProgress.findOne({
      userId,
      topic: question.topic
    });
    const totalAttempts = existingProgress.totalAttempts;
    const totalCorrect = existingProgress.correct;
    const accuracy = totalAttempts > 0
      ? Math.round((totalCorrect / totalAttempts) * 100)
      : 0;

    // Weighted topic mastery update
    // Difficulty weights: Easy = 1.0, Medium = 1.25, Hard = 1.5
    const diffMultiplier = question.difficulty === "Hard" ? 1.5 : question.difficulty === "Medium" ? 1.25 : 1.0;
    const previousScore = existingProgress ? existingProgress.masteryScore : 20;
    const scoreDelta = isCorrect ? Math.round(5 * diffMultiplier) : -Math.round(3 * diffMultiplier);
    const updatedMastery = Math.max(0, Math.min(100, previousScore + scoreDelta));

    await UserTopicProgress.findOneAndUpdate(
      { userId, topic: question.topic },
      {
        $set: {
          accuracy,
          masteryScore: updatedMastery,
          lastPracticed: new Date()
        }
      },
      { upsert: true, new: true }
    );

    // Revision Queue integration
    if (!isCorrect) {
      // Add or refresh in RevisionQueue (+1 day)
      await RevisionQueue.findOneAndUpdate(
        { userId, questionId: question._id },
        {
          $setOnInsert: {
            revisionStage: 1,
            intervalDays: 1
          },
          $set: {
            topic: question.topic,
            difficulty: question.difficulty,
            nextRevisionDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Next day
            status: "due",
            lastReviewedAt: new Date()
          },
          $push: {
            attemptHistory: {
              date: new Date(),
              correct: false
            }
          }
        },
        { upsert: true, new: true }
      );
    } else {
      // If student previously had this in revision queue and now solved it
      const existingRev = await RevisionQueue.findOne({ userId, questionId: question._id });
      if (existingRev) {
        existingRev.attemptHistory.push({ date: new Date(), correct: true });
        existingRev.lastReviewedAt = new Date();
        if (existingRev.revisionStage < 3) {
          existingRev.revisionStage += 1;
          const nextIntervalDays = existingRev.revisionStage === 2 ? 3 : 7;
          existingRev.intervalDays = nextIntervalDays;
          existingRev.nextRevisionDate = new Date(Date.now() + nextIntervalDays * 24 * 60 * 60 * 1000);
          existingRev.status = "upcoming";
        } else {
          existingRev.status = "completed";
        }
        await existingRev.save();
      }
    }

    return res.status(201).json({
      success: true,
      message: isCorrect
        ? "Correct answer! Well done."
        : "Not quite correct. Added to Smart Revision.",
      data: {
        attemptId: attempt._id,
        isCorrect,
        correctAnswer: question.correctAnswer, // Revealed only now upon submission
        explanation: question.explanation,     // Revealed only now upon submission
        attemptNumber,
        timeTaken: safeTimeTaken,
        hints: question.hints || []
      }
    });
  } catch (error) {
    console.error("Submit practice attempt error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while saving practice attempt."
    });
  }
});

/**
 * GET /api/attempts
 * Returns the authenticated student's practice attempt history.
 */
router.get("/", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const query = { userId };
    if (req.query.topic) query.topic = req.query.topic;
    if (req.query.source) query.source = req.query.source;

    const [total, attempts] = await Promise.all([
      Attempt.countDocuments(query),
      Attempt.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("questionId", "title topic difficulty slug")
        .lean()
    ]);

    return res.status(200).json({
      success: true,
      count: attempts.length,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      data: attempts
    });
  } catch (error) {
    console.error("Fetch attempts error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching attempt history."
    });
  }
});

module.exports = router;
