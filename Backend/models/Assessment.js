const mongoose = require("mongoose");

const assessmentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"],
      index: true
    },
    questions: [
      {
        questionId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Question",
          required: true
        },
        topic: String,
        difficulty: String
      }
    ],
    answers: [
      {
        questionId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Question",
          required: true
        },
        selectedOption: {
          type: Number,
          required: false,
          default: null,
          min: 0,
          max: 3
        },
        correctAnswer: {
          type: Number,
          required: true
        },
        correct: {
          type: Boolean,
          required: true
        },
        timeTaken: {
          type: Number,
          default: 0
        }
      }
    ],
    score: {
      type: Number,
      required: true,
      min: 0
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1
    },
    accuracy: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    topicWiseResults: [
      {
        topic: {
          type: String,
          required: true
        },
        total: {
          type: Number,
          required: true
        },
        correct: {
          type: Number,
          required: true
        },
        accuracy: {
          type: Number,
          required: true
        },
        initialMastery: {
          type: Number,
          required: true
        }
      }
    ],
    completedAt: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  { timestamps: true }
);

assessmentSchema.index({ userId: 1, completedAt: -1 });

module.exports = mongoose.model("Assessment", assessmentSchema);
