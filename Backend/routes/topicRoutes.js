const express = require("express");
const { UserTopicProgress, Attempt, Question } = require("../models");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

const TOPICS = [
  "Arrays",
  "Strings",
  "Hashing",
  "Binary Search",
  "Linked List",
  "Trees",
  "Graphs",
  "Dynamic Programming"
];

router.get("/mastery", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const [progressRows, attempts] = await Promise.all([
      UserTopicProgress.find({ userId }).lean(),
      Attempt.find({ userId }).select("topic correct questionId").lean()
    ]);

    const progressMap = new Map(progressRows.map((row) => [row.topic, row]));
    const topicStats = TOPICS.map((topic) => {
      const progress = progressMap.get(topic);
      const topicAttempts = attempts.filter((attempt) => attempt.topic === topic);
      const correct = topicAttempts.filter((attempt) => attempt.correct).length;
      const attemptedQuestions = new Set(
        topicAttempts.map((attempt) => attempt.questionId.toString())
      ).size;
      const accuracy = topicAttempts.length
        ? Math.round((correct / topicAttempts.length) * 100)
        : 0;
      const masteryScore = progress ? progress.masteryScore : 0;
      const hasActivity = topicAttempts.length > 0 || (progress?.totalAttempts || 0) > 0;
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
        attempts: topicAttempts.length,
        attemptedQuestions,
        solvedQuestions: progress ? progress.totalSolved : 0,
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
