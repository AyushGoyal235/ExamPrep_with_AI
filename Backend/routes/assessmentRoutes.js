const express = require("express");
const mongoose = require("mongoose");
const { protect } = require("../middleware/authMiddleware");
const {
  Question,
  Assessment,
  User,
  UserTopicProgress,
  Attempt,
  RevisionQueue,
  AssessmentDraft
} = require("../models");
const {
  canonicalTopicName,
  aggregatePracticeAttempts,
  baselineMastery
} = require("../utils/topicProgress");

const router = express.Router();
const ASSESSMENT_QUESTION_COUNT = 15;

function shuffled(values) {
  const items = values.slice();
  for (let index = items.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items;
}

function shuffledOptionOrder(question) {
  return shuffled(question.options.map((_, index) => index));
}

function formatAssessmentQuestion(question, optionOrder) {
  const data = question.toObject();
  delete data.correctAnswer;
  delete data.explanation;
  data.options = optionOrder.map((index) => question.options[index]);
  data.optionOrder = optionOrder;
  return data;
}

/**
 * GET /api/assessment/questions
 * Fetches all official diagnostic assessment questions.
 * SECURITY: Strips correctAnswer and explanation so answers are not exposed in network requests.
 */
router.get("/questions", protect, async (req, res) => {
  try {
    const allQuestions = await Question.find({ isAssessmentQuestion: true })
      .sort({ topic: 1, difficulty: 1 });

    if (allQuestions.length < ASSESSMENT_QUESTION_COUNT) {
      return res.status(404).json({
        success: false,
        message: `At least ${ASSESSMENT_QUESTION_COUNT} assessment questions are required.`
      });
    }

    if (req.query.retry === "1") {
      await AssessmentDraft.deleteOne({ userId: req.user._id });
    }

    const existingDraft = await AssessmentDraft.findOne({ userId: req.user._id }).lean();
    let questions = [];
    if (req.query.retry !== "1" && existingDraft?.questionIds?.length === 15) {
      const draftMap = new Map(
        allQuestions.map((question) => [question._id.toString(), question])
      );
      questions = existingDraft.questionIds
        .map((id) => draftMap.get(id.toString()))
        .filter(Boolean);
    }

    if (questions.length === 15) {
      const savedOrders = new Map(
        (existingDraft.optionOrders || []).map((item) => [item.questionId.toString(), item.order])
      );
      const optionOrders = questions.map((question) => {
        const order = savedOrders.get(question._id.toString());
        return Array.isArray(order)
          && order.length === question.options.length
          && order.every((value, index, values) => Number.isInteger(value) && value >= 0 && value < question.options.length && values.indexOf(value) === index)
          ? order
          : question.options.map((_, index) => index);
      });
      await AssessmentDraft.updateOne(
        { userId: req.user._id },
        {
          $set: {
            optionOrders: questions.map((question, index) => ({
              questionId: question._id,
              order: optionOrders[index]
            }))
          }
        }
      );
      return res.status(200).json({
        success: true,
        message: "Assessment questions loaded successfully.",
        count: questions.length,
        data: questions.map((question, index) => formatAssessmentQuestion(question, optionOrders[index]))
      });
    }

    const previousAttempt = await Assessment.findOne({ userId: req.user._id })
      .sort({ completedAt: -1 })
      .select("questions.questionId")
      .lean();
    const previousIds = new Set(
      (previousAttempt?.questions || []).map((item) => item.questionId.toString())
    );
    const unused = allQuestions.filter((question) => !previousIds.has(question._id.toString()));
    const pool = unused.length >= ASSESSMENT_QUESTION_COUNT ? unused : allQuestions;
    questions = shuffled(pool).slice(0, ASSESSMENT_QUESTION_COUNT);
    const optionOrders = questions.map(shuffledOptionOrder);
    await AssessmentDraft.findOneAndUpdate(
      { userId: req.user._id },
      {
        $set: {
          currentIndex: 0,
          answers: {},
          questionTimes: {},
          totalSeconds: 0,
          questionIds: questions.map((question) => question._id),
          optionOrders: questions.map((question, index) => ({
            questionId: question._id,
            order: optionOrders[index]
          })),
          updatedAtDraft: new Date()
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: "Assessment questions loaded successfully.",
      count: questions.length,
      data: questions.map((question, index) => formatAssessmentQuestion(question, optionOrders[index]))
    });
  } catch (error) {
    console.error("Fetch assessment questions error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching assessment questions."
    });
  }
});

router.get("/draft", protect, async (req, res) => {
  const draft = await AssessmentDraft.findOne({ userId: req.user._id }).lean();
  return res.json({ success: true, data: draft });
});

router.put("/draft", protect, async (req, res) => {
  const allowed = {};
  if (Number.isInteger(req.body.currentIndex)) allowed.currentIndex = Math.max(0, req.body.currentIndex);
  if (req.body.answers && typeof req.body.answers === "object") allowed.answers = req.body.answers;
  if (req.body.questionTimes && typeof req.body.questionTimes === "object") allowed.questionTimes = req.body.questionTimes;
  if (Number.isFinite(req.body.totalSeconds)) allowed.totalSeconds = Math.max(0, req.body.totalSeconds);
  if (Array.isArray(req.body.questionIds)) {
    allowed.questionIds = req.body.questionIds.filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );
  }
  allowed.updatedAtDraft = new Date();
  const draft = await AssessmentDraft.findOneAndUpdate(
    { userId: req.user._id },
    { $set: allowed },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return res.json({ success: true, data: draft });
});

router.delete("/draft", protect, async (req, res) => {
  await AssessmentDraft.deleteOne({ userId: req.user._id });
  return res.json({ success: true, message: "Assessment draft cleared." });
});

/**
 * POST /api/assessment/submit
 * Evaluates student answers securely on the server.
 * Calculates score, accuracy, and topic-wise mastery baseline.
 * Persists Assessment, UserTopicProgress, Attempts, and RevisionQueue.
 */
router.post("/submit", protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const { answers } = req.body;

    if (!Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Answers array is required."
      });
    }

    // Extract and validate all question IDs
    const questionIds = answers.map((a) => a.questionId);
    const uniqueQuestionIds = new Set(questionIds.map((id) => String(id)));
    const validObjectIds = questionIds.every((id) => mongoose.Types.ObjectId.isValid(id));
    if (!validObjectIds) {
      return res.status(400).json({
        success: false,
        message: "One or more submitted question IDs are invalid."
      });
    }

    if (uniqueQuestionIds.size !== questionIds.length) {
      return res.status(400).json({
        success: false,
        message: "Duplicate assessment questions are not allowed."
      });
    }

    if (answers.length !== ASSESSMENT_QUESTION_COUNT) {
      return res.status(400).json({
        success: false,
        message: `Assessment must contain exactly ${ASSESSMENT_QUESTION_COUNT} answers.`
      });
    }

    // Fetch authoritative questions from the database with correct answers & explanations
    const authQuestions = await Question.find({
      _id: { $in: questionIds },
      isAssessmentQuestion: true
    });

    if (authQuestions.length !== answers.length) {
      return res.status(400).json({
        success: false,
        message: "Mismatch between submitted questions and authorized assessment questions."
      });
    }

    const questionMap = new Map();
    authQuestions.forEach((q) => {
      questionMap.set(q._id.toString(), q);
    });

    // Validate every answer before any mutation begins.
    for (const ans of answers) {
      const q = questionMap.get(String(ans.questionId));
      if (!q) {
        return res.status(400).json({
          success: false,
          message: `Unrecognized question ID: ${ans.questionId}`
        });
      }

      if (ans.selectedOption !== null && ans.selectedOption !== undefined) {
        const selectedOption = Number(ans.selectedOption);
        if (!Number.isInteger(selectedOption) || selectedOption < 0 || selectedOption > 3) {
          return res.status(400).json({
            success: false,
            message: `Invalid option selected for question "${q.title}".`
          });
        }
      }

      if (ans.timeTaken !== undefined) {
        const timeTaken = Number(ans.timeTaken);
        if (!Number.isFinite(timeTaken) || timeTaken < 0) {
          return res.status(400).json({
            success: false,
            message: `Invalid time taken for question "${q.title}".`
          });
        }
      }
    }

    const submissionSignature = answers
      .map((answer) => [
        String(answer.questionId),
        answer.selectedOption === null || answer.selectedOption === undefined
          ? null
          : Number(answer.selectedOption)
      ])
      .sort((a, b) => a[0].localeCompare(b[0]));
    const recentAssessment = await Assessment.findOne({
      userId,
      createdAt: { $gte: new Date(Date.now() - 2 * 60 * 1000) }
    })
      .sort({ createdAt: -1 })
      .select("answers.questionId answers.selectedOption")
      .lean();

    if (recentAssessment) {
      const previousSignature = recentAssessment.answers
        .map((answer) => [
          String(answer.questionId),
          answer.selectedOption === null || answer.selectedOption === undefined
            ? null
            : Number(answer.selectedOption)
        ])
        .sort((a, b) => a[0].localeCompare(b[0]));
      if (JSON.stringify(previousSignature) === JSON.stringify(submissionSignature)) {
        return res.status(429).json({
          success: false,
          message: "This assessment was already submitted."
        });
      }
    }

    let correctCount = 0;
    const evaluatedAnswers = [];
    const questionSummaries = [];
    const topicStats = {};
    const detailedReview = [];

    for (const ans of answers) {
      const q = questionMap.get(ans.questionId.toString());
      if (!q) {
        return res.status(400).json({
          success: false,
          message: `Unrecognized question ID: ${ans.questionId}`
        });
      }

      const isUnanswered = ans.selectedOption === null || ans.selectedOption === undefined;
      const selectedOption = isUnanswered ? null : Number(ans.selectedOption);
      if (!isUnanswered && (!Number.isInteger(selectedOption) || selectedOption < 0 || selectedOption > 3)) {
        return res.status(400).json({
          success: false,
          message: `Invalid option selected for question "${q.title}".`
        });
      }

      const isCorrect = !isUnanswered && selectedOption === q.correctAnswer;
      if (isCorrect) correctCount++;

      const timeTaken = Math.max(0, Number(ans.timeTaken) || 0);

      evaluatedAnswers.push({
        questionId: q._id,
        selectedOption,
        correctAnswer: q.correctAnswer,
        correct: isCorrect,
        timeTaken
      });

      const canonicalTopic = canonicalTopicName(q.topic) || q.topic;
      questionSummaries.push({
        questionId: q._id,
        topic: canonicalTopic,
        difficulty: q.difficulty
      });

      // Track topic stats
      if (!topicStats[canonicalTopic]) {
        topicStats[canonicalTopic] = { total: 0, correct: 0 };
      }
      topicStats[canonicalTopic].total += 1;
      if (isCorrect) {
        topicStats[canonicalTopic].correct += 1;
      }

      // Prepare detailed feedback with explanation (only revealed upon submission)
      detailedReview.push({
        questionId: q._id,
        title: q.title,
        description: q.description,
        topic: canonicalTopic,
        difficulty: q.difficulty,
        options: q.options,
        selectedOption,
        correctAnswer: q.correctAnswer,
        isCorrect,
        isUnanswered,
        explanation: q.explanation
      });

      // Log attempt
      await Attempt.create({
        userId,
        questionId: q._id,
        correct: isCorrect,
        selectedOption,
        timeTaken,
        topic: canonicalTopic,
        difficulty: q.difficulty,
        source: "assessment"
      });

      // If answered incorrectly, automatically enqueue into Smart Revision
      if (!isCorrect) {
        await RevisionQueue.findOneAndUpdate(
          { userId, questionId: q._id },
          {
            $setOnInsert: {
              revisionStage: 1,
              intervalDays: 1,
              attemptHistory: []
            },
            $set: {
              topic: canonicalTopic,
              difficulty: q.difficulty,
              nextRevisionDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Next day
              status: "due"
            }
          },
          { upsert: true, new: true }
        );
      }
    }

    const totalQuestions = answers.length;
    const accuracy = Math.round((correctCount / totalQuestions) * 100);

    // Compute topic results and initial baseline mastery
    const topicWiseResults = [];
    const strongTopics = [];
    const weakTopics = [];
    const practiceAttempts = await Attempt.find({
      userId,
      source: "practice"
    }).select("topic correct questionId").lean();
    const practiceByTopic = aggregatePracticeAttempts(practiceAttempts);

    for (const [topic, stats] of Object.entries(topicStats)) {
      const { accuracy: topicAccuracy, initialMastery } = baselineMastery(stats.correct, stats.total);

      topicWiseResults.push({
        topic,
        total: stats.total,
        correct: stats.correct,
        accuracy: topicAccuracy,
        initialMastery
      });

      if (topicAccuracy >= 70) {
        strongTopics.push(topic);
      } else {
        weakTopics.push(topic);
      }

      const practice = practiceByTopic.get(topic);
      const existingProgress = await UserTopicProgress.findOne({ userId, topic });

      if (practice?.total) {
        await UserTopicProgress.findOneAndUpdate(
          { userId, topic },
          {
            $set: {
              totalAttempts: practice.total,
              totalSolved: practice.totalSolved,
              correct: practice.correct,
              wrong: practice.total - practice.correct,
              accuracy: practice.accuracy,
              masteryScore: existingProgress?.masteryScore ?? initialMastery,
              baselineMasteryScore: initialMastery,
              baselineAccuracy: topicAccuracy,
              lastPracticed: existingProgress?.lastPracticed || new Date()
            }
          },
          { upsert: true, new: true }
        );
      } else {
        await UserTopicProgress.findOneAndUpdate(
          { userId, topic },
          {
            $set: {
              totalAttempts: 0,
              totalSolved: 0,
              correct: 0,
              wrong: 0,
              accuracy: 0,
              masteryScore: initialMastery,
              baselineMasteryScore: initialMastery,
              baselineAccuracy: topicAccuracy,
              lastPracticed: existingProgress?.lastPracticed || null
            }
          },
          { upsert: true, new: true }
        );

      }
    }

    // Save Assessment record
    const assessment = await Assessment.create({
      userId,
      questions: questionSummaries,
      answers: evaluatedAnswers,
      score: correctCount,
      totalQuestions,
      accuracy,
      topicWiseResults,
      completedAt: new Date()
    });
    await AssessmentDraft.deleteOne({ userId });

    // Mark user as having completed the assessment
    await User.findByIdAndUpdate(userId, {
      hasCompletedAssessment: true
    });

    return res.status(201).json({
      success: true,
      message: "Assessment submitted and evaluated successfully.",
      data: {
        assessmentId: assessment._id,
        score: correctCount,
        totalQuestions,
        accuracy,
        topicWiseResults,
        strongTopics,
        weakTopics,
        detailedReview
      }
    });
  } catch (error) {
    console.error("Submit assessment error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while evaluating assessment."
    });
  }
});

/**
 * GET /api/assessment/history
 * Returns the authenticated student's previous diagnostic assessments.
 */
router.get("/history", protect, async (req, res) => {
  try {
    const assessments = await Assessment.find({ userId: req.user._id })
      .sort({ completedAt: -1 })
      .select("-answers.questionId");

    return res.status(200).json({
      success: true,
      count: assessments.length,
      data: assessments
    });
  } catch (error) {
    console.error("Fetch assessment history error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching assessment history."
    });
  }
});

router.get("/history/:id", protect, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid assessment ID." });
    }
    const assessment = await Assessment.findOne({
      _id: req.params.id,
      userId: req.user._id
    }).populate("answers.questionId", "title description topic difficulty options correctAnswer explanation").lean();
    if (!assessment) {
      return res.status(404).json({ success: false, message: "Assessment not found." });
    }
    const detailedReview = assessment.answers.map((answer) => {
      const question = answer.questionId || {};
      const isUnanswered = answer.selectedOption === null || answer.selectedOption === undefined;
      return {
        questionId: question._id,
        title: question.title,
        description: question.description,
        topic: question.topic,
        difficulty: question.difficulty,
        options: question.options || [],
        selectedOption: answer.selectedOption,
        correctAnswer: answer.correctAnswer,
        isCorrect: answer.correct,
        isUnanswered,
        explanation: question.explanation
      };
    });
    return res.json({
      success: true,
      data: {
        ...assessment,
        detailedReview
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Unable to load assessment history." });
  }
});

module.exports = router;
