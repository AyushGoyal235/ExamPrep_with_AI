const express = require("express");
const { StudyPlan, UserTopicProgress, RevisionQueue, LeetCodeProgress, Assessment, Attempt } = require("../models");
const leetCodeBank = require("../data/leetcodeQuestionBank");
const { protect } = require("../middleware/authMiddleware");
const {
  normalizeTopicName,
  aggregatePracticeAttempts,
  finiteScore,
  baselineMastery,
  topicMasteryScore
} = require("../utils/topicProgress");

const router = express.Router();
const DIFFICULTY_ORDER = { Easy: 0, Medium: 1, Hard: 2 };

function dateKey(value = new Date()) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().split("T")[0];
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
    (assessment?.topicWiseResults || []).map((row) => {
      const total = finiteScore(row.total) ?? 0;
      const correct = finiteScore(row.correct) ?? 0;
      return [normalizeTopicName(row.topic), {
        ...row,
        initialMastery: baselineMastery(correct, total).initialMastery
      }];
    })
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
    const mastery = topicMasteryScore(progress, practice, assessed);
    const accuracy = practice?.total
      ? Math.round((practice.correct / practice.total) * 100)
      : finiteScore(assessed?.accuracy);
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
    .filter((problem) => normalizeTopicName(problem.topic) === normalizeTopicName(topic))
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
    const user = req.user;
    const target = user.targetDate ? new Date(user.targetDate) : null;
    const todayKey = dateKey();
    const targetKey = target ? dateKey(target) : null;
    if (!targetKey) {
      return res.status(400).json({
        success: false,
        code: "DEADLINE_REQUIRED",
        message: "Set a target date in My Goals before generating a deadline-based roadmap."
      });
    }
    if (targetKey < todayKey) {
      return res.status(400).json({
        success: false,
        code: "TARGET_DATE_PASSED",
        message: "Your saved target date has passed. Update it in My Goals before generating a roadmap."
      });
    }

    const today = new Date(`${todayKey}T00:00:00.000Z`);
    const targetDay = new Date(`${targetKey}T00:00:00.000Z`);
    const hours = Math.max(1, Math.min(12, Number(user.dailyHours) || 2));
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
    const planningTopics = weak.length ? weak : additional;
    if (!planningTopics.length) {
      return res.status(400).json({
        success: false,
        code: "WEAK_TOPICS_REQUIRED",
        message: "Complete an assessment or practice questions to identify topics for a personalized plan."
      });
    }

    const sequences = {
      Arrays: ["Array traversal and invariants", "Prefix sums and two pointers", "Sliding windows"],
      Strings: ["String indexing and frequency maps", "Palindrome and matching patterns", "String DP"],
      "Binary Search": ["Search boundaries and invariants", "Rotated arrays", "Answer-space search"],
      "Linked List": ["Pointer traversal", "Fast and slow pointers", "List reversal"],
      "Stack and Queue": ["Stack and queue operations", "Monotonic patterns", "Expression parsing"],
      Trees: ["Tree traversal and structure", "Recursion and level order", "Lowest common ancestor"],
      "Binary Search Tree": ["BST invariants", "Search and insertion", "Range operations"],
      "Recursion and Backtracking": ["Base cases and recursion trees", "Subsets and permutations", "Constraint backtracking"],
      "Dynamic Programming": ["DP states and transitions", "One-dimensional DP", "Subsequence and grid DP"],
      Graphs: ["Graph representation", "BFS and DFS", "Shortest paths"],
      Greedy: ["Greedy choice and proof", "Intervals and sorting", "Exchange arguments"],
      Hashing: ["Hash maps and sets", "Frequency counting", "Key design"]
    };
    const solvedSlugs = new Set(solvedProblems.map((item) => item.slug));
    const mistakeCountByTopic = new Map();
    for (const attempt of recentAttempts) {
      if (attempt.source !== "practice" || attempt.correct) continue;
      const key = normalizeTopicName(attempt.topic);
      if (key) mistakeCountByTopic.set(key, (mistakeCountByTopic.get(key) || 0) + 1);
    }
    const dueRevisionByTopic = new Map();
    for (const revision of dueRevision) {
      const key = normalizeTopicName(revision.topic);
      if (!key) continue;
      if (!dueRevisionByTopic.has(key)) dueRevisionByTopic.set(key, []);
      dueRevisionByTopic.get(key).push(revision.questionId?.title || revision.topic);
    }
    const missedCountByTopic = new Map();
    for (const missed of missedTasks) {
      const key = normalizeTopicName(missed.topic);
      if (key) missedCountByTopic.set(key, (missedCountByTopic.get(key) || 0) + 1);
    }

    const questionGroups = planningTopics.map((item) => {
      const easy = questionsForTopic(item.topic, new Map())
        .filter((question) => question.difficulty === "Easy");
      return [
        ...easy.filter((question) => !solvedSlugs.has(question.slug)),
        ...easy.filter((question) => solvedSlugs.has(question.slug))
      ];
    });
    const easyQuestionPool = [];
    const questionSlugs = new Set();
    for (let questionIndex = 0; questionGroups.some((group) => questionIndex < group.length); questionIndex++) {
      for (const group of questionGroups) {
        const question = group[questionIndex];
        if (!question || questionSlugs.has(question.slug)) continue;
        questionSlugs.add(question.slug);
        easyQuestionPool.push({
          slug: question.slug,
          title: question.title,
          topic: question.topic,
          difficulty: question.difficulty,
          url: question.url
        });
      }
    }
    if (easyQuestionPool.length < 2) {
      return res.status(400).json({
        success: false,
        code: "EASY_QUESTIONS_UNAVAILABLE",
        message: "The curated question bank does not have two Easy questions for your current focus topics."
      });
    }

    const dailyBudgetMinutes = Math.round(hours * 60);
    const baseTaskMinutes = Math.floor(dailyBudgetMinutes / 5);
    const remainingTaskMinutes = dailyBudgetMinutes - baseTaskMinutes * 5;
    const taskMinutes = Array.from({ length: 5 }, (_, index) =>
      baseTaskMinutes + (index < remainingTaskMinutes ? 1 : 0)
    );
    const roadmap = planningTopics.map((item, index) => {
      const concepts = sequences[item.topic] || [`Core ${item.topic} fundamentals`, `Common ${item.topic} patterns`];
      const completionDate = new Date(today);
      completionDate.setUTCDate(completionDate.getUTCDate() + Math.min(index, availableDays - 1));
      return {
        topic: item.topic,
        masteryScore: item.masteryScore,
        concepts: concepts.slice(0, item.masteryScore !== null && item.masteryScore < 35 ? 2 : 1),
        estimatedMinutes: dailyBudgetMinutes,
        completionDate: dateKey(completionDate),
        questions: questionGroups[index].map((question) => ({
          id: question.id,
          title: question.title,
          topic: question.topic,
          difficulty: question.difficulty,
          url: question.url
        }))
      };
    });

    const planByDate = new Map();
    const preferredLanguage = user.preferredLanguage || "Java";
    for (let dayIndex = 0; dayIndex < availableDays; dayIndex++) {
      const planDate = new Date(today);
      planDate.setUTCDate(planDate.getUTCDate() + dayIndex);
      const taskDate = dateKey(planDate);
      const firstQuestionIndex = (dayIndex * 2) % easyQuestionPool.length;
      const selectedQuestions = [
        easyQuestionPool[firstQuestionIndex],
        easyQuestionPool[(firstQuestionIndex + 1) % easyQuestionPool.length]
      ];
      const revisionTopic = planningTopics[dayIndex % planningTopics.length];
      const studyTopic = planningTopics[(dayIndex + 1) % planningTopics.length];
      const reviewTopic = planningTopics[(dayIndex + 2) % planningTopics.length];
      const revisionKey = normalizeTopicName(revisionTopic.topic);
      const studyConcepts = sequences[studyTopic.topic]
        || [`Core ${studyTopic.topic} fundamentals`, `Common ${studyTopic.topic} patterns`];
      const studyConcept = studyConcepts[dayIndex % studyConcepts.length];
      const revisionNotes = sequences[revisionTopic.topic] || [`Core ${revisionTopic.topic} patterns`];
      const revisionDetails = [
        `${revisionTopic.masteryScore === null ? "Review" : `Mastery is ${revisionTopic.masteryScore}%; review`} ${revisionNotes.slice(0, 2).join(" and ")}`,
        mistakeCountByTopic.get(revisionKey)
          ? `${mistakeCountByTopic.get(revisionKey)} recent incorrect practice answer${mistakeCountByTopic.get(revisionKey) === 1 ? "" : "s"}`
          : null,
        dueRevisionByTopic.get(revisionKey)?.length
          ? `due revision: ${dueRevisionByTopic.get(revisionKey).slice(0, 2).join(", ")}`
          : null,
        missedCountByTopic.get(revisionKey)
          ? `${missedCountByTopic.get(revisionKey)} missed study task${missedCountByTopic.get(revisionKey) === 1 ? "" : "s"}`
          : null
      ].filter(Boolean).join(". ");
      const taskDetails = [
        {
          title: "LeetCode Question 1",
          topic: selectedQuestions[0].topic,
          minutes: taskMinutes[0],
          type: "challenge",
          difficulty: "Easy",
          priority: "high",
          instructions: `Solve this Easy problem in ${preferredLanguage}; explain the approach and its time and space complexity.`,
          leetcodeQuestions: [selectedQuestions[0]]
        },
        {
          title: "LeetCode Question 2",
          topic: selectedQuestions[1].topic,
          minutes: taskMinutes[1],
          type: "challenge",
          difficulty: "Easy",
          priority: "high",
          instructions: `Solve this different Easy problem in ${preferredLanguage}; compare its pattern with the first question.`,
          leetcodeQuestions: [selectedQuestions[1]]
        },
        {
          title: `Topic Revision: ${revisionTopic.topic}`,
          topic: revisionTopic.topic,
          minutes: taskMinutes[2],
          type: "revision",
          difficulty: null,
          priority: "high",
          instructions: `${revisionDetails}. Revisit your notes and explain the key ideas without looking them up.`,
          leetcodeQuestions: []
        },
        {
          title: `Study Material: ${studyConcept}`,
          topic: studyTopic.topic,
          minutes: taskMinutes[3],
          type: "concept",
          difficulty: null,
          priority: "medium",
          instructions: `Study ${studyConcept} for ${studyTopic.topic} in ${preferredLanguage}. Work through a small example and write down when this pattern is useful.`,
          leetcodeQuestions: []
        },
        {
          title: `Practice Review: ${reviewTopic.topic}`,
          topic: reviewTopic.topic,
          minutes: taskMinutes[4],
          type: "summary",
          difficulty: null,
          priority: "medium",
          instructions: `Review previous ${reviewTopic.topic} mistakes, revise your notes, explain time and space complexity, and recall important patterns from memory.`,
          leetcodeQuestions: []
        }
      ];
      planByDate.set(taskDate, taskDetails.map((task, index) => ({
        id: `${taskDate}-task-${index + 1}-${task.leetcodeQuestions[0]?.slug || normalizeTopicName(task.topic).replace(/\s+/g, "-")}`,
        originalDate: taskDate,
        ...task,
        done: false,
        status: "pending"
      })));
    }
    const unplannedTaskCount = 0;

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
        const completedTaskKeys = new Set(existing.tasks
          .filter((task) => task.done)
          .map((task) => `${task.type}:${normalizeTopicName(task.topic)}:${task.title}:${task.leetcodeQuestions?.[0]?.slug || ""}`));
        existing.tasks = newTasks.map((task) => {
          const taskKey = `${task.type}:${normalizeTopicName(task.topic)}:${task.title}:${task.leetcodeQuestions?.[0]?.slug || ""}`;
          const done = completedTaskKeys.has(taskKey);
          return { ...task, done, status: done ? "completed" : "pending" };
        });
        existing.dailyHours = hours;
        existing.originalGoals = {
          dailyHours: hours,
          targetDate: target,
          goal: user.goal,
          level: user.level,
          preferredLanguage: user.preferredLanguage,
          studiedTopics: user.studiedTopics || []
        };
        existing.roadmap = roadmap;
        existing.topicProgress = topicProgress;
        existing.availableDays = availableDays;
        existing.scheduleVersion = scheduleVersion;
        existing.unplannedTaskCount = unplannedTaskCount;
        existing.completed = existing.tasks.length === 5 && existing.tasks.every((task) => task.done);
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
            goal: user.goal,
            level: user.level,
            preferredLanguage: user.preferredLanguage,
            studiedTopics: user.studiedTopics || []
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
        tasksPerDay: 5,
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
