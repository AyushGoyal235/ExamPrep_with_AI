const mongoose = require("mongoose");

const revisionQueueSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"],
      index: true
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Question",
      required: [true, "Question ID is required"],
      index: true
    },
    topic: {
      type: String,
      required: true,
      index: true
    },
    difficulty: {
      type: String,
      required: true,
      enum: ["Easy", "Medium", "Hard"]
    },
    revisionStage: {
      type: Number,
      default: 1, // 1: +1 day, 2: +3 days, 3: +7 days
      min: 1,
      max: 4
    },
    intervalDays: {
      type: Number,
      default: 1
    },
    nextRevisionDate: {
      type: Date,
      required: true,
      index: true
    },
    lastReviewedAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ["due", "upcoming", "overdue", "completed"],
      default: "upcoming",
      index: true
    },
    attemptHistory: [
      {
        date: {
          type: Date,
          default: Date.now
        },
        correct: Boolean
      }
    ]
  },
  { timestamps: true }
);

revisionQueueSchema.index({ userId: 1, questionId: 1 }, { unique: true });
revisionQueueSchema.index({ userId: 1, nextRevisionDate: 1, status: 1 });

module.exports = mongoose.model("RevisionQueue", revisionQueueSchema);
