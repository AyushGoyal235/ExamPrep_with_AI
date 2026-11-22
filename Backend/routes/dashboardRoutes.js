const express = require("express");
const { Attempt, UserTopicProgress, StudyPlan, RevisionQueue } = require("../models");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
const TOPICS = ["Arrays", "Strings", "Hashing", "Binary Search", "Linked List", "Trees", "Graphs", "Dynamic Programming"];

function todayKey(date = new Date()) {
  return date.toISOString().split("T")[0];
}

router.get("/", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [attempts, progress, todayPlan, revisionCount] = await Promise.all([
      Attempt.find({ userId })
        .sort({ createdAt: -1 })
        .populate("questionId", "title topic difficulty")
        .lean(),
      UserTopicProgress.find({ userId }).lean(),
      StudyPlan.findOne({ userId, date: todayKey() }).lean(),
      RevisionQueue.countDocuments({
        userId,
        status: { $in: ["due", "overdue", "upcoming"] }
      })
    ]);

    const correctAttempts = attempts.filter((attempt) => attempt.correct);
    const solvedQuestionIds = new Set(
      correctAttempts.map((attempt) => attempt.questionId?._id?.toString()
        || attempt.questionId?.toString())
    );
    const totalAccuracy = attempts.length
      ? Math.round((correctAttempts.length / attempts.length) * 100)
      : null;
    const todayAttempts = attempts.filter((attempt) =>
      new Date(attempt.createdAt) >= today
    );
    const weakestTopics = progress
      .slice()
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .slice(0, 3)
      .map((row) => row.topic);
    const progressMap = new Map(progress.map((row) => [row.topic, row]));
    const topicProgress = TOPICS.map((topic) => {
      const row = progressMap.get(topic);
      return {
        topic,
        masteryScore: row?.masteryScore || 0,
        accuracy: row?.accuracy || 0,
        totalSolved: row?.totalSolved || 0,
        totalAttempts: row?.totalAttempts || 0
      };
    });
    const masteryAverage = topicProgress.length
      ? Math.round(topicProgress.reduce((sum, row) => sum + row.masteryScore, 0) / topicProgress.length)
      : 0;
    const practiceContribution = Math.min(attempts.length * 3, 15);
    const readiness = attempts.length === 0
      ? 0
      : Math.max(5, Math.min(100, Math.round(
          masteryAverage * 0.65
          + (totalAccuracy === null ? 20 : totalAccuracy) * 0.25
          + practiceContribution
        )));
    const planTasks = todayPlan?.tasks || [];
    const completedTasks = planTasks.filter((task) => task.done).length;

    return res.json({
      success: true,
      data: {
        profile: {
          name: req.user.name,
          goal: req.user.goal,
          dailyHours: req.user.dailyHours
        },
        questionsAttempted: attempts.length,
        questionsSolved: solvedQuestionIds.size,
        overallAccuracy: totalAccuracy,
        todayAttempts: todayAttempts.length,
        todayCorrectAttempts: todayAttempts.filter((attempt) => attempt.correct).length,
        masteryAverage,
        readiness,
        weakestTopics,
        revisionCount,
        planCompletion: planTasks.length
          ? Math.round((completedTasks / planTasks.length) * 100)
          : 0,
        todayTasks: planTasks,
        topicProgress: topicProgress.sort((a, b) => b.masteryScore - a.masteryScore),
        recentActivity: attempts.slice(0, 8).map((attempt) => ({
          id: attempt._id,
          question: attempt.questionId?.title || "Practice question",
          topic: attempt.topic,
          difficulty: attempt.difficulty,
          correct: attempt.correct,
          createdAt: attempt.createdAt
        }))
      }
    });
  } catch (error) {
    console.error("Dashboard data error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load dashboard data."
    });
  }
});

module.exports = router;
