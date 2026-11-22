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
    difficulty: {
      type: String,
      enum: ["Easy", "Medium", "Hard", null],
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
    }
  },
  { timestamps: true }
);

studyPlanSchema.index({ userId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("StudyPlan", studyPlanSchema);
