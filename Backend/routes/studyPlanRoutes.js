const express = require("express");
const { StudyPlan, UserTopicProgress, RevisionQueue, Question, LeetCodeProgress } = require("../models");
const leetCodeBank = require("../data/leetcodeQuestionBank");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
const FEATURED_PROBLEM_SLUGS = {
  Arrays: ["two-sum", "best-time-to-buy-and-sell-stock", "maximum-subarray"],
  "Binary Search": [
    "binary-search",
    "search-insert-position",
    "find-first-and-last-position-of-element-in-sorted-array"
  ]
};

function dateKey(date = new Date()) {
  return date.toISOString().split("T")[0];
}

router.get("/", protect, async (req, res) => {
  try {
    const date = typeof req.query.date === "string" ? req.query.date : dateKey();
    const plan = await StudyPlan.findOne({ userId: req.user._id, date }).lean();
    return res.json({ success: true, data: plan });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to load study plan." });
  }
});

router.get("/history", protect, async (req, res) => {
  try {
    const plans = await StudyPlan.find({ userId: req.user._id })
      .sort({ date: -1 })
      .limit(30)
      .lean();
    return res.json({ success: true, data: plans });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to load plan history." });
  }
});

router.get("/leetcode/recommendations", protect, async (req, res) => {
  try {
    const progressRows = await UserTopicProgress.find({ userId: req.user._id }).lean();
    const weakTopics = progressRows
      .filter((row) => Number.isFinite(row.masteryScore) && row.masteryScore < 70)
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .slice(0, 3);

    const solvedOrPending = await LeetCodeProgress.find({ userId: req.user._id }).lean();
    const statusMap = new Map(solvedOrPending.map((item) => [item.slug, item.status]));

    const recommendations = [];
    const recommendedSlugs = new Set();
    for (const progress of weakTopics) {
      const topicProblems = leetCodeBank.filter((problem) => problem.topic === progress.topic);
      const sorted = topicProblems.slice().sort((a, b) => {
        const rank = { Easy: 0, Medium: 1, Hard: 2 };
        return rank[a.difficulty] - rank[b.difficulty];
      });
      const featured = FEATURED_PROBLEM_SLUGS[progress.topic];
      const selected = featured
        ? featured.map((slug) => sorted.find((problem) => problem.slug === slug)).filter(Boolean)
        : ["Easy", "Medium", "Hard"]
          .map((difficulty) => sorted.find((problem) => problem.difficulty === difficulty))
          .filter(Boolean);
      for (const problem of selected) {
        if (recommendedSlugs.has(problem.slug)) continue;
        recommendedSlugs.add(problem.slug);
        recommendations.push({
          ...problem,
          status: statusMap.get(problem.slug) || "pending"
        });
      }
    }

    const solvedCount = solvedOrPending.filter((item) => item.status === "solved").length;
    return res.json({
      success: true,
      data: {
        weakTopics: weakTopics.map((row) => ({
          topic: row.topic,
          masteryScore: row.masteryScore
        })),
        recommendations,
        solvedCount,
        bankCount: leetCodeBank.length
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to load LeetCode recommendations." });
  }
});

router.patch("/leetcode/:slug/status", protect, async (req, res) => {
  const status = req.body.status;
  if (!["pending", "solved"].includes(status)) {
    return res.status(400).json({ success: false, message: "Status must be pending or solved." });
  }
  const problem = leetCodeBank.find((item) => item.slug === req.params.slug);
  if (!problem) {
    return res.status(404).json({ success: false, message: "LeetCode problem not found." });
  }
  const record = await LeetCodeProgress.findOneAndUpdate(
    { userId: req.user._id, slug: problem.slug },
    {
      $set: {
        title: problem.title,
        topic: problem.topic,
        difficulty: problem.difficulty,
        url: problem.url,
        status
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return res.json({ success: true, data: record });
});

router.post("/generate", protect, async (req, res) => {
  try {
    const date = typeof req.body.date === "string" ? req.body.date : dateKey();
    const hours = Math.max(1, Math.min(12, Number(req.user.dailyHours) || 2));
    const [progress, dueRevision, solvedProblems] = await Promise.all([
      UserTopicProgress.find({ userId: req.user._id }).lean(),
      RevisionQueue.find({
        userId: req.user._id,
        status: { $in: ["due", "overdue"] }
      })
        .populate("questionId", "title")
        .lean(),
      LeetCodeProgress.find({ userId: req.user._id, status: "solved" })
        .select("slug")
        .lean()
    ]);

    const topicOrder = progress
      .slice()
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .map((row) => row.topic);
    const allTopics = Array.from(new Set(leetCodeBank.map((problem) => problem.topic)));
    const orderedTopics = [...topicOrder, ...allTopics.filter((topic) => !topicOrder.includes(topic))];
    const taskCount = Math.max(2, Math.round(hours * 2));
    const baseTaskMinutes = Math.round((hours * 60) / taskCount);
    const solvedSlugs = new Set(solvedProblems.map((item) => item.slug));
    const tasks = [];

    for (let i = 0; i < taskCount; i++) {
      let taskMinutes = baseTaskMinutes;
      let topic = orderedTopics[i % orderedTopics.length];
      let type = i % 3 === 0 ? "concept" : i % 3 === 1 ? "practice" : "summary";
      let title = i % 3 === 0
        ? `Review ${topic} concepts`
        : i % 3 === 1
          ? `Practice 2 ${topic} questions`
          : `Summarize one ${topic} pattern`;
      let questionId = null;
      let leetcodeSlug = null;
      let leetcodeUrl = null;
      let difficulty = null;

      if (i === 0 && dueRevision.length) {
        const revision = dueRevision[0];
        type = "revision";
        title = `Revise: ${revision.questionId?.title || revision.topic}`;
        questionId = revision.questionId?._id || revision.questionId || null;
        topic = revision.topic;
      } else if (i > 0 && i <= orderedTopics.length) {
        const topicProblems = leetCodeBank.filter((problem) => problem.topic === topic);
        const unsolved = topicProblems.filter((problem) => !solvedSlugs.has(problem.slug));
        const chosen = (unsolved.length ? unsolved : topicProblems)[i % Math.max(1, (unsolved.length || topicProblems.length))];
        if (chosen) {
          type = "challenge";
          title = `Solve: ${chosen.title}`;
          leetcodeSlug = chosen.slug;
          leetcodeUrl = chosen.url;
          difficulty = chosen.difficulty;
          taskMinutes = chosen.difficulty === "Hard" ? 45 : chosen.difficulty === "Medium" ? 35 : 25;
        }
      } else if (type === "practice") {
        const question = await Question.findOne({
          topic,
          isAssessmentQuestion: false
        }).sort({ difficulty: 1 }).select("_id").lean();
        questionId = question?._id || null;
      }

      tasks.push({
        id: `task-${Date.now()}-${i}`,
        title,
        topic,
        minutes: taskMinutes,
        type,
        questionId,
        leetcodeSlug,
        leetcodeUrl,
        difficulty,
        done: false
      });
    }

    const existingPlan = await StudyPlan.findOne({ userId: req.user._id, date });
    if (existingPlan) {
      existingPlan.previousVersions.push({
        dailyHours: existingPlan.dailyHours,
        tasks: existingPlan.tasks.map((task) => task.toObject()),
        completed: existingPlan.completed,
        generatedAt: existingPlan.generatedAt
      });
      await existingPlan.save();
    }

    const plan = await StudyPlan.findOneAndUpdate(
      { userId: req.user._id, date },
      {
        $set: {
          dailyHours: hours,
          tasks,
          completed: false,
          generatedAt: new Date()
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(201).json({ success: true, data: plan });
  } catch (error) {
    console.error("Generate study plan error:", error);
    return res.status(500).json({ success: false, message: "Unable to generate study plan." });
  }
});

router.patch("/tasks/:taskId", protect, async (req, res) => {
  try {
    const plan = await StudyPlan.findOne({
      userId: req.user._id,
      date: typeof req.body.date === "string" ? req.body.date : dateKey()
    });
    if (!plan) {
      return res.status(404).json({ success: false, message: "Study plan not found." });
    }

    const task = plan.tasks.find((item) => item.id === req.params.taskId);
    if (!task) {
      return res.status(404).json({ success: false, message: "Task not found." });
    }

    task.done = Boolean(req.body.done);
    plan.completed = plan.tasks.length > 0 && plan.tasks.every((item) => item.done);
    await plan.save();

    return res.json({ success: true, data: plan });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to update task." });
  }
});

module.exports = router;
