const express = require("express");
const { RevisionQueue, UserTopicProgress, Attempt, Assessment } = require("../models");
const { protect } = require("../middleware/authMiddleware");
const {
  TOPIC_NAMES,
  mergeProgressRows,
  aggregatePracticeAttempts,
  latestBaselineByTopic,
  topicMasteryScore
} = require("../utils/topicProgress");

const router = express.Router();

router.get("/", protect, async (req, res) => {
  try {
    const now = new Date();
    const [entries, progressRows, practiceAttempts, assessment] = await Promise.all([
      RevisionQueue.find({ userId: req.user._id })
        .populate("questionId", "title topic difficulty")
        .sort({ nextRevisionDate: 1 })
        .lean(),
      UserTopicProgress.find({ userId: req.user._id }).lean(),
      Attempt.find({ userId: req.user._id, source: "practice" }).select("topic correct questionId").lean(),
      Assessment.findOne({ userId: req.user._id }).sort({ completedAt: -1 }).lean()
    ]);

    const due = entries
      .filter((entry) => entry.status !== "completed" && entry.nextRevisionDate <= now)
      .map((entry) => ({
        ...entry,
        status: entry.status === "overdue" ? "overdue" : "due"
      }));
    const upcoming = entries.filter((entry) =>
      entry.status !== "completed" && entry.nextRevisionDate > now
    );
    const completed = entries.filter((entry) => entry.status === "completed");
    const progressMap = mergeProgressRows(progressRows);
    const practiceMap = aggregatePracticeAttempts(practiceAttempts);
    const baselineMap = latestBaselineByTopic(assessment);
    const weakTopics = TOPIC_NAMES
      .map((topic) => {
        const progress = progressMap.get(topic);
        const practice = practiceMap.get(topic);
        const baseline = baselineMap.get(topic);
        return {
          topic,
          masteryScore: topicMasteryScore(progress, practice, baseline),
          accuracy: practice?.accuracy ?? baseline?.accuracy ?? 0
        };
      })
      .filter((item) => item.masteryScore > 0 || item.accuracy > 0)
      .filter((item) => item.masteryScore < 60 || item.accuracy < 60)
      .sort((a, b) => a.masteryScore - b.masteryScore);

    return res.json({
      success: true,
      data: { due, upcoming, completed, weakTopics, total: entries.length }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to load revision queue." });
  }
});

router.patch("/question/:questionId/revise", protect, async (req, res) => {
  try {
    const entry = await RevisionQueue.findOne({
      questionId: req.params.questionId,
      userId: req.user._id
    });
    if (!entry) {
      return res.status(404).json({ success: false, message: "Revision item not found." });
    }
    entry.attemptHistory.push({ date: new Date(), correct: true });
    entry.lastReviewedAt = new Date();
    entry.revisionStage = Math.min(3, entry.revisionStage + 1);
    entry.intervalDays = entry.revisionStage === 2 ? 3 : entry.revisionStage === 3 ? 7 : 1;
    entry.nextRevisionDate = new Date(Date.now() + entry.intervalDays * 24 * 60 * 60 * 1000);
    entry.status = entry.revisionStage >= 3 ? "completed" : "upcoming";
    await entry.save();
    return res.json({ success: true, data: entry });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to update revision item." });
  }
});

router.patch("/:id/revise", protect, async (req, res) => {
  try {
    const entry = await RevisionQueue.findOne({
      _id: req.params.id,
      userId: req.user._id
    });
    if (!entry) {
      return res.status(404).json({ success: false, message: "Revision item not found." });
    }

    entry.attemptHistory.push({ date: new Date(), correct: true });
    entry.lastReviewedAt = new Date();

    if (entry.revisionStage < 3) {
      entry.revisionStage += 1;
      entry.intervalDays = entry.revisionStage === 2 ? 3 : 7;
      entry.nextRevisionDate = new Date(
        Date.now() + entry.intervalDays * 24 * 60 * 60 * 1000
      );
      entry.status = "upcoming";
    } else {
      entry.status = "completed";
    }

    await entry.save();
    return res.json({ success: true, data: entry });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to update revision item." });
  }
});

module.exports = router;
