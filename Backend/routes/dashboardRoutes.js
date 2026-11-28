const express = require("express");
const { Attempt, UserTopicProgress, StudyPlan, RevisionQueue, Assessment } = require("../models");
const { protect } = require("../middleware/authMiddleware");
const {
  TOPIC_NAMES,
  aggregatePracticeAttempts,
  mergeProgressRows,
  latestBaselineByTopic,
  topicMasteryScore
} = require("../utils/topicProgress");

const router = express.Router();

function todayKey(date = new Date()) {
  return date.toISOString().split("T")[0];
}

router.get("/", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [attempts, progress, todayPlan, revisionCount, latestAssessment] = await Promise.all([
      Attempt.find({ userId, source: "practice" })
        .sort({ createdAt: -1 })
        .populate("questionId", "title topic difficulty")
        .lean(),
      UserTopicProgress.find({ userId }).lean(),
      StudyPlan.findOne({ userId, date: todayKey() }).lean(),
      RevisionQueue.countDocuments({
        userId,
        status: { $in: ["due", "overdue", "upcoming"] }
      }),
      Assessment.findOne({ userId }).sort({ completedAt: -1 }).lean()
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
    const progressMap = mergeProgressRows(progress);
    const practiceMap = aggregatePracticeAttempts(attempts);
    const baselineMap = latestBaselineByTopic(latestAssessment);
    const topicProgress = TOPIC_NAMES.map((topic) => {
      const row = progressMap.get(topic);
      const practice = practiceMap.get(topic);
      const baseline = baselineMap.get(topic);
      return {
        topic,
        masteryScore: topicMasteryScore(row, practice, baseline),
        accuracy: practice?.accuracy ?? baseline?.accuracy ?? 0,
        totalSolved: practice?.totalSolved || 0,
        totalAttempts: practice?.total || 0
      };
    });
    const weakestTopics = topicProgress
      .filter((row) => row.masteryScore > 0 || row.totalAttempts > 0)
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .slice(0, 3)
      .map((row) => row.topic);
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
