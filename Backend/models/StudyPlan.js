const mongoose = require("mongoose");

const studyPlanTaskSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true
    },
    title: {
      type: String,
      required: true
    },
    topic: {
      type: String,
      required: true
    },
    minutes: {
      type: Number,
      required: true,
      min: 5
    },
    type: {
      type: String,
      enum: ["concept", "practice", "revision", "challenge", "summary"],
      default: "practice"
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Question",
      default: null
    },
    done: {
      type: Boolean,
      default: false
    },
    leetcodeSlug: {
      type: String,
      default: null
    },
    leetcodeUrl: {
      type: String,
      default: null
    },
    leetcodeQuestions: {
      type: [
        {
          slug: String,
          title: String,
          difficulty: { type: String, enum: ["Easy", "Medium", "Hard"] },
          url: String
        }
      ],
      default: []
    },
    difficulty: {
      type: String,
      enum: ["Easy", "Medium", "Hard", null],
      default: null
    },
    instructions: {
      type: String,
      default: ""
    },
    priority: {
      type: String,
      enum: ["high", "medium", "low"],
      default: "medium"
    },
    status: {
      type: String,
      enum: ["pending", "completed", "missed", "rescheduled"],
      default: "pending"
    },
    originalDate: {
      type: String,
      default: null
    },
    rescheduledFrom: {
      type: String,
      default: null
    }
  }
);

const studyPlanVersionSchema = new mongoose.Schema(
  {
    dailyHours: {
      type: Number,
      default: 2,
      min: 1,
      max: 12
    },
    tasks: {
      type: [studyPlanTaskSchema],
      default: []
    },
    completed: {
      type: Boolean,
      default: false
    },
    generatedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const studyPlanSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"],
      index: true
    },
    date: {
      type: String,
      required: [true, "Plan date (YYYY-MM-DD) is required"]
    },
    dailyHours: {
      type: Number,
      default: 2,
      min: 1,
      max: 12
    },
    tasks: {
      type: [studyPlanTaskSchema],
      default: []
    },
    previousVersions: {
      type: [studyPlanVersionSchema],
      default: []
    },
    completed: {
      type: Boolean,
      default: false
    },
    generatedAt: {
      type: Date,
      default: Date.now
    },
    originalGoals: {
      dailyHours: { type: Number, default: null },
      targetDate: { type: Date, default: null },
      goal: { type: String, default: null },
      level: { type: String, default: null },
      preferredLanguage: { type: String, default: null },
      studiedTopics: { type: [String], default: [] }
    },
    roadmap: {
      type: [
        {
          topic: String,
          masteryScore: Number,
          concepts: [String],
          estimatedMinutes: Number,
          completionDate: String,
          questions: [
            {
              id: String,
              title: String,
              topic: String,
              difficulty: String,
              url: String
            }
          ]
        }
      ],
      default: []
    },
    topicProgress: {
      type: [
        {
          topic: String,
          masteryScore: Number,
          accuracy: Number,
          status: { type: String, enum: ["weak", "additional", "sufficient"] }
        }
      ],
      default: []
    },
    availableDays: {
      type: Number,
      default: 0
    },
    scheduleVersion: {
      type: Number,
      default: 1
    },
    unplannedTaskCount: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true }
);

studyPlanSchema.index({ userId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("StudyPlan", studyPlanSchema);
