const mongoose = require("mongoose");

const attemptSchema = new mongoose.Schema(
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
    correct: {
      type: Boolean,
      required: [true, "Attempt correctness is required"]
    },
    selectedOption: {
      type: Number,
      min: 0,
      max: 3
    },
    timeTaken: {
      type: Number,
      default: 0,
      min: 0
    },
    attemptNumber: {
      type: Number,
      default: 1,
      min: 1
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
    source: {
      type: String,
      enum: ["practice", "assessment", "revision"],
      default: "practice"
    }
  },
  { timestamps: true }
);

attemptSchema.index({ userId: 1, createdAt: -1 });
attemptSchema.index({ userId: 1, questionId: 1 });
attemptSchema.index({ userId: 1, topic: 1 });

module.exports = mongoose.model("Attempt", attemptSchema);
