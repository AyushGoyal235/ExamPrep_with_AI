const express = require("express");
const { UserTopicProgress, Attempt, Question, Assessment } = require("../models");
const { protect } = require("../middleware/authMiddleware");
const {
  TOPIC_NAMES,
  canonicalTopicName,
  aggregatePracticeAttempts,
  mergeProgressRows,
  latestBaselineByTopic,
  topicMasteryScore
} = require("../utils/topicProgress");

const router = express.Router();

router.get("/mastery", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const [progressRows, attempts, assessment] = await Promise.all([
      UserTopicProgress.find({ userId }).lean(),
      Attempt.find({ userId, source: "practice" }).select("topic correct questionId").lean(),
      Assessment.findOne({ userId }).sort({ completedAt: -1 }).lean()
    ]);

    const progressMap = mergeProgressRows(progressRows);
    const practiceMap = aggregatePracticeAttempts(attempts);
    const baselineMap = latestBaselineByTopic(assessment);
    const topicStats = TOPIC_NAMES.map((topic) => {
      const progress = progressMap.get(topic);
      const practice = practiceMap.get(topic);
      const baseline = baselineMap.get(topic);
      const masteryScore = topicMasteryScore(progress, practice, baseline);
      const accuracy = practice
        ? practice.accuracy
        : baseline?.accuracy ?? 0;
      const attemptedQuestions = practice?.totalSolved || 0;
      const hasActivity = (practice?.total || 0) > 0 || baseline !== undefined || (progress?.totalAttempts || 0) > 0;
      const classification = !hasActivity
        ? "unassessed"
        : masteryScore >= 70
          ? "strong"
          : masteryScore >= 40
            ? "average"
            : "weak";

      return {
        topic,
        masteryScore,
        accuracy,
        attempts: practice?.total || 0,
        attemptedQuestions,
        solvedQuestions: practice?.totalSolved || 0,
        classification
      };
    });

    const weakTopics = topicStats
      .filter((topic) => topic.classification === "weak")
      .sort((a, b) => a.masteryScore - b.masteryScore || b.accuracy - a.accuracy);
    const strongTopics = topicStats.filter((topic) => topic.classification === "strong");
    const averageTopics = topicStats.filter((topic) => topic.classification === "average");
    const recommendedTopic = weakTopics[0]?.topic
      || topicStats
        .filter((topic) => topic.classification !== "unassessed")
        .sort((a, b) => a.masteryScore - b.masteryScore)[0]?.topic
      || null;

    let recommendedQuestion = null;
    if (recommendedTopic) {
      const solvedIds = attempts
        .filter((attempt) => attempt.correct)
        .map((attempt) => attempt.questionId);
      recommendedQuestion = await Question.findOne({
        topic: recommendedTopic,
        _id: { $nin: solvedIds }
      })
        .sort({ difficulty: 1 })
        .select("-correctAnswer -explanation")
        .lean();
    }

    const masteryAverage = topicStats.length
      ? Math.round(topicStats.reduce((sum, topic) => sum + topic.masteryScore, 0) / topicStats.length)
      : 0;

    return res.json({
      success: true,
      data: {
        topics: topicStats,
        weakTopics,
        strongTopics,
        averageTopics,
        masteryAverage,
        recommendedTopic,
        recommendedQuestion
      }
    });
  } catch (error) {
    console.error("Topic mastery error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load topic mastery."
    });
  }
});

module.exports = router;
