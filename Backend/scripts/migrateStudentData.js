const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const mongoose = require("mongoose");
const {
  User,
  Question,
  Attempt,
  UserTopicProgress,
  StudyPlan,
  RevisionQueue,
  StudentData
} = require("../models");

async function migrateStudentData() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI in .env");
    process.exit(1);
  }

  try {
    console.log("Connecting to MongoDB for migration...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected successfully.");

    const studentDataRecords = await StudentData.find();
    console.log(`Found ${studentDataRecords.length} StudentData record(s) to inspect for migration.`);

    let migratedUsers = 0;
    let migratedProgressCount = 0;
    let migratedAttemptsCount = 0;
    let migratedRevisionCount = 0;
    let migratedPlansCount = 0;

    for (const record of studentDataRecords) {
      const userId = record.user;
      if (!userId) continue;

      const user = await User.findById(userId);
      if (!user) continue;

      const state = record.state || {};

      // 1. Migrate profile fields to User document
      if (state.profile) {
        let needsUserUpdate = false;
        if (!user.goal && state.profile.goal) {
          user.goal = state.profile.goal;
          needsUserUpdate = true;
        }
        if (!user.level && state.profile.level) {
          user.level = state.profile.level;
          needsUserUpdate = true;
        }
        if ((!user.dailyHours || user.dailyHours === 2) && state.profile.hours) {
          user.dailyHours = Number(state.profile.hours) || 2;
          needsUserUpdate = true;
        }
        if (!user.targetDate && state.profile.targetDate) {
          user.targetDate = new Date(state.profile.targetDate);
          needsUserUpdate = true;
        }
        if (!user.preferredLanguage && state.profile.language) {
          user.preferredLanguage = state.profile.language;
          needsUserUpdate = true;
        }
        if (state.profile.name && user.name !== state.profile.name && state.profile.name !== "Student") {
          user.name = state.profile.name;
          needsUserUpdate = true;
        }
        if (needsUserUpdate) {
          user.isOnboarded = true;
          await user.save();
          migratedUsers++;
        }
      }

      // 2. Migrate Topic Mastery into UserTopicProgress
      if (state.mastery && typeof state.mastery === "object") {
        for (const [topic, score] of Object.entries(state.mastery)) {
          const validTopics = [
            "Arrays",
            "Strings",
            "Hashing",
            "Binary Search",
            "Linked List",
            "Trees",
            "Graphs",
            "Dynamic Programming"
          ];
          if (!validTopics.includes(topic)) continue;

          await UserTopicProgress.findOneAndUpdate(
            { userId, topic },
            {
              $setOnInsert: {
                totalSolved: 0,
                totalAttempts: 0,
                correct: 0,
                wrong: 0,
                accuracy: 0
              },
              $set: {
                masteryScore: Math.min(100, Math.max(0, Number(score) || 0)),
                lastPracticed: new Date()
              }
            },
            { upsert: true, new: true }
          );
          migratedProgressCount++;
        }
      }

      // 3. Migrate Tasks into StudyPlan
      if (Array.isArray(state.tasks) && state.tasks.length > 0) {
        const todayStr = new Date().toISOString().split("T")[0];
        const formattedTasks = state.tasks.map((t, idx) => ({
          id: t.id || `migrated-task-${idx}`,
          title: t.title || "Study Task",
          topic: t.topic || "Arrays",
          minutes: Number(t.minutes) || 25,
          type: "practice",
          done: Boolean(t.done)
        }));

        await StudyPlan.findOneAndUpdate(
          { userId, date: todayStr },
          {
            $set: {
              tasks: formattedTasks,
              dailyHours: Number(state.profile?.hours) || 2,
              completed: formattedTasks.every((t) => t.done)
            }
          },
          { upsert: true, new: true }
        );
        migratedPlansCount++;
      }

      // 4. Migrate Revision into RevisionQueue
      if (Array.isArray(state.revision) && state.revision.length > 0) {
        for (const item of state.revision) {
          // Look up matching question by title or slug
          let question = null;
          if (mongoose.Types.ObjectId.isValid(item.id)) {
            question = await Question.findById(item.id);
          }
          if (!question && item.title) {
            question = await Question.findOne({ title: new RegExp(`^${item.title.trim()}$`, "i") });
          }
          if (!question) {
            // Find any question in the same topic or default
            question = await Question.findOne({ topic: item.topic || "Arrays" });
          }

          if (question) {
            await RevisionQueue.findOneAndUpdate(
              { userId, questionId: question._id },
              {
                $setOnInsert: {
                  revisionStage: 1,
                  intervalDays: 1,
                  attemptHistory: []
                },
                $set: {
                  topic: question.topic,
                  difficulty: question.difficulty,
                  nextRevisionDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
                  status: "due"
                }
              },
              { upsert: true, new: true }
            );
            migratedRevisionCount++;
          }
        }
      }

      // 5. Migrate Attempts into Attempt collection
      if (Array.isArray(state.attempts) && state.attempts.length > 0) {
        for (const [idx, att] of state.attempts.entries()) {
          let question = null;
          if (att.id && mongoose.Types.ObjectId.isValid(att.id)) {
            question = await Question.findById(att.id);
          }
          if (!question && att.title) {
            question = await Question.findOne({ title: new RegExp(`^${att.title.trim()}$`, "i") });
          }
          if (!question) {
            question = await Question.findOne({ topic: att.topic || "Arrays" });
          }

          if (question) {
            const attemptDate = att.at ? new Date(att.at) : new Date();
            // Avoid duplicate attempts with same user, question, and exact timestamp
            const existingAttempt = await Attempt.findOne({
              userId,
              questionId: question._id,
              createdAt: attemptDate
            });

            if (!existingAttempt) {
              await Attempt.create({
                userId,
                questionId: question._id,
                correct: Boolean(att.correct),
                timeTaken: Number(att.timeTaken) || 45,
                attemptNumber: idx + 1,
                topic: question.topic,
                difficulty: question.difficulty,
                source: "practice",
                createdAt: attemptDate
              });
              migratedAttemptsCount++;
            }
          }
        }
      }
    }

    console.log("Migration summary:");
    console.log(`- Users updated: ${migratedUsers}`);
    console.log(`- Topic progress records upserted: ${migratedProgressCount}`);
    console.log(`- Attempts migrated: ${migratedAttemptsCount}`);
    console.log(`- Revision records created: ${migratedRevisionCount}`);
    console.log(`- Study plans saved: ${migratedPlansCount}`);
    console.log("Original StudentData records were left intact (NOT deleted).");

    await mongoose.disconnect();
    console.log("Database disconnected. Migration finished successfully.");
    process.exit(0);
  } catch (error) {
    console.error("Migration failed:", error);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  }
}

if (require.main === module) {
  migrateStudentData();
}

module.exports = migrateStudentData;
