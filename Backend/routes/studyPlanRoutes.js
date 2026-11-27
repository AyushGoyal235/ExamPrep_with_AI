const express = require("express");
const { StudyPlan, UserTopicProgress, RevisionQueue, LeetCodeProgress, Assessment, Attempt } = require("../models");
const leetCodeBank = require("../data/leetcodeQuestionBank");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();
const DIFFICULTY_ORDER = { Easy: 0, Medium: 1, Hard: 2 };

function dateKey(date = new Date()) {
  return date.toISOString().split("T")[0];
}

function finiteScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function normalizeTopicName(topic) {
  const normalized = String(topic || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (normalized === "dp") return "dynamic programming";
  return normalized.replace(/s$/, "");
}

function getSupportedTopicNames(user) {
  const topics = new Map();
  const candidates = [
    ...leetCodeBank.map((problem) => problem.topic),
    ...(Array.isArray(user.studiedTopics) ? user.studiedTopics : [])
  ];
  for (const candidate of candidates) {
    const topic = typeof candidate === "string" ? candidate.trim() : "";
    const key = normalizeTopicName(topic);
    if (topic && key && !topics.has(key)) topics.set(key, topic);
  }
  return Array.from(topics.values());
}

function getTopicInsights(progressRows, assessment, attempts, supportedTopics, includeAll = false) {
  const progressByTopic = new Map(
    progressRows.map((row) => [normalizeTopicName(row.topic), row])
  );
  const assessmentByTopic = new Map(
    (assessment?.topicWiseResults || []).map((row) => [normalizeTopicName(row.topic), row])
  );
  const attemptByTopic = new Map();
  for (const attempt of attempts) {
    if (attempt.source !== "practice") continue;
    const topicKey = normalizeTopicName(attempt.topic);
    if (!topicKey) continue;
    if (!attemptByTopic.has(topicKey)) attemptByTopic.set(topicKey, { total: 0, correct: 0 });
    const stats = attemptByTopic.get(topicKey);
    stats.total++;
    if (attempt.correct) stats.correct++;
  }

  const topics = new Map();
  const candidates = supportedTopics || [
    ...leetCodeBank.map((problem) => problem.topic),
    ...progressRows.map((row) => row.topic),
    ...(assessment?.topicWiseResults || []).map((row) => row.topic),
    ...attemptByTopic.keys()
  ];
  for (const candidate of candidates) {
    const topic = String(candidate || "").trim();
    const topicKey = normalizeTopicName(topic);
    if (topicKey && !topics.has(topicKey)) topics.set(topicKey, topic);
  }

  const insights = [];
  for (const [topicKey, topic] of topics) {
    const progress = progressByTopic.get(topicKey);
    const assessed = assessmentByTopic.get(topicKey);
    const practice = attemptByTopic.get(topicKey);
    const mastery = finiteScore(progress?.masteryScore) ?? finiteScore(assessed?.initialMastery);
    const accuracy = progress?.totalAttempts > 0
      ? finiteScore(progress.accuracy)
      : finiteScore(assessed?.accuracy) ?? (
        practice?.total
          ? Math.round((practice.correct / practice.total) * 100)
          : null
      );
    const hasEvidence = mastery !== null || accuracy !== null;
    if (!hasEvidence && !includeAll) continue;

    const weak = (mastery !== null && mastery < 60) || (accuracy !== null && accuracy < 60);
    const partial = !weak && (
      (mastery !== null && mastery < 80) ||
      (accuracy !== null && accuracy < 80)
    );
    const additional = !weak && (includeAll || partial);
    if (!weak && !additional) continue;

    const evidence = [
      mastery !== null ? `mastery ${Math.round(mastery)}%` : null,
      accuracy !== null ? `accuracy ${Math.round(accuracy)}%` : null
    ].filter(Boolean).join(" and ");
    insights.push({
      topic,
      masteryScore: mastery,
      accuracy,
      status: weak ? "weak" : "additional",
      reason: weak
        ? `${evidence} indicates this topic needs priority practice.`
        : partial
          ? `${evidence} shows partial understanding that can improve with practice.`
          : "This supported topic is not currently classified as weak."
    });
  }

  return insights.sort((a, b) => {
    if (a.status !== b.status) return a.status === "weak" ? -1 : 1;
    return (a.masteryScore ?? a.accuracy ?? 100) - (b.masteryScore ?? b.accuracy ?? 100);
  });
}

function questionsForTopic(topic, statusMap) {
  return leetCodeBank
    .filter((problem) => problem.topic === topic)
    .slice()
    .sort((a, b) => DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty])
    .map((problem) => ({
      ...problem,
      status: statusMap.get(problem.slug) || "pending"
    }));
}

function goalsMatch(snapshot, user, targetKey) {
    return Boolean(snapshot)
      && Number(snapshot.dailyHours) === Number(user.dailyHours)
      && snapshot.targetDate
      && dateKey(new Date(snapshot.targetDate)) === targetKey
      && snapshot.goal === user.goal
      && snapshot.level === user.level
      && snapshot.preferredLanguage === user.preferredLanguage
      && JSON.stringify((snapshot.studiedTopics || []).slice().sort())
        === JSON.stringify((user.studiedTopics || []).slice().sort());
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
    const [progressRows, assessment, attempts] = await Promise.all([
      UserTopicProgress.find({ userId: req.user._id }).lean(),
      Assessment.findOne({ userId: req.user._id }).sort({ completedAt: -1 }).lean(),
      Attempt.find({ userId: req.user._id }).select("topic correct source").lean()
    ]);
    const supportedTopics = getSupportedTopicNames(req.user);
    const insights = getTopicInsights(progressRows, assessment, attempts, supportedTopics, true);
    const weakTopics = insights.filter((item) => item.status === "weak");
    const additionalTopics = insights.filter((item) => item.status === "additional");
    const savedPlan = await StudyPlan.findOne({ userId: req.user._id }).sort({ generatedAt: -1 }).lean();
    const targetKey = req.user.targetDate ? dateKey(new Date(req.user.targetDate)) : null;
    const todayKey = dateKey();
    const availableDays = targetKey && targetKey >= todayKey
      ? Math.floor((new Date(`${targetKey}T00:00:00.000Z`) - new Date(`${todayKey}T00:00:00.000Z`)) / 86400000) + 1
      : 0;
    const savedGoalsMatch = savedPlan && goalsMatch(savedPlan.originalGoals, req.user, targetKey);

    return res.json({
      success: true,
      data: {
        weakTopics,
        additionalTopics,
        roadmap: savedGoalsMatch ? savedPlan.roadmap || [] : [],
        goals: {
          dailyHours: req.user.dailyHours,
          targetDate: req.user.targetDate,
          goal: req.user.goal,
          level: req.user.level,
          preferredLanguage: req.user.preferredLanguage,
          studiedTopics: req.user.studiedTopics || []
        },
        availableDays,
        unplannedTaskCount: savedGoalsMatch ? savedPlan.unplannedTaskCount || 0 : 0,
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
    const target = req.user.targetDate ? new Date(req.user.targetDate) : null;
    const todayKey = dateKey();
    const targetKey = target && !Number.isNaN(target.getTime()) ? dateKey(target) : null;
    const today = new Date(`${todayKey}T00:00:00.000Z`);
    const targetDay = targetKey ? new Date(`${targetKey}T00:00:00.000Z`) : null;
    if (!targetKey || targetDay < today) {
      return res.status(400).json({
        success: false,
        code: "DEADLINE_REQUIRED",
        message: "Set a target date in My Goals before generating a deadline-based roadmap."
      });
    }

    const hours = Math.max(1, Math.min(12, Number(req.user.dailyHours) || 2));
    const availableDays = Math.max(1, Math.floor((targetDay - today) / 86400000) + 1);
    const pastPlans = await StudyPlan.find({
      userId: req.user._id,
      date: { $lt: todayKey }
    });
    const missedTasks = [];
    for (const pastPlan of pastPlans) {
      let changed = false;
      for (const task of pastPlan.tasks) {
        if (!task.done && task.status !== "missed") {
          task.status = "missed";
          missedTasks.push({ ...task.toObject(), status: "missed" });
          changed = true;
        }
      }
      if (changed) await pastPlan.save();
    }
    const [progress, latestAssessment, recentAttempts, dueRevision, solvedProblems] = await Promise.all([
      UserTopicProgress.find({ userId: req.user._id }).lean(),
      Assessment.findOne({ userId: req.user._id }).sort({ completedAt: -1 }).lean(),
      Attempt.find({ userId: req.user._id }).select("topic correct source").lean(),
      RevisionQueue.find({ userId: req.user._id, status: { $in: ["due", "overdue"] } }).populate("questionId", "title").lean(),
      LeetCodeProgress.find({ userId: req.user._id, status: "solved" }).select("slug").lean()
    ]);

    const topicProgress = getTopicInsights(progress, latestAssessment, recentAttempts);
    const weak = topicProgress.filter((item) => item.status === "weak");
    const additional = topicProgress.filter((item) => item.status === "additional");

    const sequences = {
      Arrays: ["Fundamentals and traversal", "Prefix Sum", "Two Pointers", "Sliding Window", "Kadane's Algorithm", "Medium problem solving", "Revision and topic evaluation"],
      Strings: ["String basics and character indexing", "Palindromes and validation", "Hashing and frequency maps", "Pattern matching", "String DP", "Revision and topic evaluation"],
      "Binary Search": ["Search invariant and boundaries", "Classic binary search", "Search in sorted/rotated arrays", "Answer-space binary search", "Revision and topic evaluation"],
      "Linked List": ["Pointers and traversal", "Fast and slow pointers", "Insertion and reversal", "Two-pointer list problems", "Revision and topic evaluation"],
      "Stack and Queue": ["Stack and queue operations", "Monotonic stack", "Monotonic queue", "Expression and parsing patterns", "Revision and topic evaluation"],
      Trees: ["Tree representation and traversal", "Depth and height", "Recursion and level order", "Lowest common ancestor", "Revision and topic evaluation"],
      "Binary Search Tree": ["BST invariants", "Search and insertion", "Range operations", "Construct and validate BST", "Revision and topic evaluation"],
      "Recursion and Backtracking": ["Recursion fundamentals", "Branching and base cases", "Subsets and permutations", "Constraint backtracking", "Revision and topic evaluation"],
      "Dynamic Programming": ["DP states and transitions", "1D DP", "String and subsequence DP", "2D DP", "Revision and topic evaluation"],
      Graphs: ["Graph representation", "Breadth-first search", "Depth-first search", "Shortest paths", "Revision and topic evaluation"],
      Greedy: ["Greedy proof patterns", "Intervals", "Sorting-based greedy", "Exchange arguments", "Revision and topic evaluation"],
      Hashing: ["Hash maps and sets", "Frequency counting", "Collision and key patterns", "Revision and topic evaluation"]
    };

    const solvedSlugs = new Set(solvedProblems.map((item) => item.slug));
    let cumulativeRoadmapMinutes = 0;
    const roadmap = weak.map((item) => {
      const sorted = questionsForTopic(item.topic, new Map());
      const concepts = sequences[item.topic] || [`Core ${item.topic} concepts`, `Worked examples`, `Pattern practice`, `Revision and topic evaluation`];
      const learningConcepts = concepts.slice(0, -1);
      const unsolved = sorted.filter((problem) => !solvedSlugs.has(problem.slug));
      const availablePractice = unsolved.length ? unsolved : sorted;
      const selectedProblems = ["Easy", "Medium", "Hard"]
        .map((difficulty) => availablePractice.find((problem) => problem.difficulty === difficulty))
        .filter(Boolean);
      const estimatedMinutes = learningConcepts.length * 30
        + selectedProblems.reduce((sum, problem) => sum + (
          problem.difficulty === "Hard" ? 45 : problem.difficulty === "Medium" ? 35 : 25
        ), 30);
      cumulativeRoadmapMinutes += estimatedMinutes;
      const completionIndex = Math.min(
        availableDays - 1,
        Math.max(0, Math.ceil(cumulativeRoadmapMinutes / (hours * 60)) - 1)
      );
      const completionDate = new Date(today);
      completionDate.setUTCDate(completionDate.getUTCDate() + completionIndex);
      return {
        topic: item.topic,
        masteryScore: item.masteryScore,
        concepts,
        estimatedMinutes,
        completionDate: dateKey(completionDate),
        questions: sorted.map((problem) => ({
          id: problem.id,
          title: problem.title,
          topic: problem.topic,
          difficulty: problem.difficulty,
          url: problem.url
        }))
      };
    });

    let taskTemplates = [];
    for (const road of roadmap) {
      const learningConcepts = road.concepts.slice(0, -1);
      for (const concept of learningConcepts) {
        taskTemplates.push({
          title: `Learn ${concept}`,
          topic: road.topic,
          minutes: 30,
          type: "concept",
          difficulty: null,
          priority: "high",
          instructions: `Study ${concept} using ${req.user.preferredLanguage || "your preferred language"} and work through one example.`
        });
      }
      const unsolved = road.questions.filter((question) => !solvedSlugs.has(question.id));
      const availablePractice = unsolved.length ? unsolved : road.questions;
      const practiceProblems = ["Easy", "Medium", "Hard"]
        .map((difficulty) => availablePractice.find((problem) => problem.difficulty === difficulty))
        .filter(Boolean);
      practiceProblems.forEach((problem) => taskTemplates.push({
        title: `Solve ${problem.title}`,
        topic: road.topic,
        minutes: problem.difficulty === "Hard" ? 45 : problem.difficulty === "Medium" ? 35 : 25,
        type: "challenge",
        difficulty: problem.difficulty,
        leetcodeSlug: problem.id,
        leetcodeUrl: problem.url,
        priority: "high",
        instructions: `Solve this ${problem.difficulty} ${road.topic} problem in ${req.user.preferredLanguage || "your preferred language"} and review the key pattern.`
      }));
      taskTemplates.push({
        title: `Revise and evaluate ${road.topic}`,
        topic: road.topic,
        minutes: 30,
        type: "revision",
        difficulty: null,
        priority: "medium",
        instructions: `Review your ${road.topic} notes and mistakes, then explain the main patterns without looking at your notes.`
      });
    }

    for (const missed of missedTasks.slice(0, 5)) {
      taskTemplates.unshift({
        title: `Rescheduled: ${missed.title}`,
        topic: missed.topic,
        minutes: Math.min(45, missed.minutes || 30),
        type: missed.type || "practice",
        difficulty: missed.difficulty || null,
        leetcodeSlug: missed.leetcodeSlug || null,
        leetcodeUrl: missed.leetcodeUrl || null,
        questionId: missed.questionId || null,
        priority: "high",
        status: "rescheduled",
        rescheduledFrom: missed.originalDate || missed.date || null
      });
    }

    if (dueRevision.length) {
      for (const revision of dueRevision.slice(0, 3)) {
        taskTemplates.unshift({
          title: `Revise: ${revision.questionId?.title || revision.topic}`,
          topic: revision.topic,
          minutes: 20,
          type: "revision",
          questionId: revision.questionId?._id || revision.questionId || null,
          difficulty: null,
          priority: "high",
          instructions: `Retry the question you missed in ${revision.topic}, then record what caused the mistake.`
        });
      }
    }

    const savedPlansInRange = await StudyPlan.find({
      userId: req.user._id,
      date: { $gte: todayKey, $lte: targetKey }
    }).select("date tasks").lean();
    const completedMinutesByDate = new Map(
      savedPlansInRange.map((plan) => [
        plan.date,
        plan.tasks.filter((task) => task.done).reduce((sum, task) => sum + task.minutes, 0)
      ])
    );
    const planByDate = new Map();
    let templateIndex = 0;
    for (let dayIndex = 0; dayIndex < availableDays && templateIndex < taskTemplates.length; dayIndex++) {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() + dayIndex);
      const taskDate = dateKey(date);
      let remaining = Math.max(0, hours * 60 - (completedMinutesByDate.get(taskDate) || 0));
      const tasks = [];
      while (templateIndex < taskTemplates.length && remaining > 0) {
        const template = taskTemplates[templateIndex];
        if (template.minutes <= remaining) {
          tasks.push({
            id: `${taskDate}-${template.topic}-${templateIndex}-${Date.now()}`,
            originalDate: taskDate,
            ...template,
            done: false
          });
          remaining -= template.minutes;
          templateIndex++;
        } else {
          break;
        }
      }
      planByDate.set(taskDate, tasks);
    }
    const unplannedTaskCount = taskTemplates.length - templateIndex;

    let scheduleVersion = 1;
    const latestPlan = await StudyPlan.findOne({ userId: req.user._id }).sort({ generatedAt: -1 });
    if (latestPlan) scheduleVersion = (latestPlan.scheduleVersion || 1) + 1;

    for (const [dateKey, newTasks] of planByDate) {
      const existing = await StudyPlan.findOne({ userId: req.user._id, date: dateKey });
      if (existing) {
        existing.previousVersions.push({
          dailyHours: existing.dailyHours,
          tasks: existing.tasks.map((task) => task.toObject()),
          completed: existing.completed,
          generatedAt: existing.generatedAt
        });
        const completedTasks = existing.tasks.filter((task) => task.done);
        existing.tasks = [...completedTasks, ...newTasks.filter((task) => !completedTasks.some((done) => done.id === task.id))];
        existing.dailyHours = hours;
        existing.originalGoals = {
          dailyHours: hours,
          targetDate: target,
          goal: req.user.goal,
          level: req.user.level,
          preferredLanguage: req.user.preferredLanguage,
          studiedTopics: req.user.studiedTopics || []
        };
        existing.roadmap = roadmap;
        existing.topicProgress = topicProgress;
        existing.availableDays = availableDays;
        existing.scheduleVersion = scheduleVersion;
        existing.unplannedTaskCount = unplannedTaskCount;
        existing.completed = existing.tasks.length > 0 && existing.tasks.every((task) => task.done);
        existing.generatedAt = new Date();
        await existing.save();
      } else {
        await StudyPlan.create({
          userId: req.user._id,
          date: dateKey,
          dailyHours: hours,
          tasks: newTasks,
          completed: false,
          generatedAt: new Date(),
          originalGoals: {
            dailyHours: hours,
            targetDate: target,
            goal: req.user.goal,
            level: req.user.level,
            preferredLanguage: req.user.preferredLanguage,
            studiedTopics: req.user.studiedTopics || []
          },
          roadmap,
          topicProgress,
          availableDays,
          scheduleVersion,
          unplannedTaskCount
        });
      }
    }

    const plan = await StudyPlan.findOne({ userId: req.user._id, date: todayKey });
    return res.status(201).json({
      success: true,
      data: plan,
      meta: {
        availableDays,
        targetDate: targetKey,
        dailyHours: hours,
        unplannedTaskCount,
        weakTopics: weak.map((item) => item.topic),
        additionalPracticeTopics: additional.map((item) => item.topic),
        roadmap
      }
    });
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
    task.status = task.done ? "completed" : "pending";
    plan.completed = plan.tasks.length > 0 && plan.tasks.every((item) => item.done);
    await plan.save();

    return res.json({ success: true, data: plan });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to update task." });
  }
});

module.exports = router;
