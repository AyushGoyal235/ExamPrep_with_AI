const mongoose = require("mongoose");

const userTopicProgressSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"],
      index: true
    },
    topic: {
      type: String,
      required: [true, "Topic name is required"],
      enum: [
        "Arrays",
        "Strings",
        "Hashing",
        "Binary Search",
        "Linked List",
        "Trees",
        "Graphs",
        "Dynamic Programming"
      ]
    },
    totalSolved: {
      type: Number,
      default: 0,
      min: 0
    },
    totalAttempts: {
      type: Number,
      default: 0,
      min: 0
    },
    correct: {
      type: Number,
      default: 0,
      min: 0
    },
    wrong: {
      type: Number,
      default: 0,
      min: 0
    },
    accuracy: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    masteryScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    baselineMasteryScore: {
      type: Number,
      default: null,
      min: 0,
      max: 100
    },
    baselineAccuracy: {
      type: Number,
      default: null,
      min: 0,
      max: 100
    },
    lastPracticed: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

userTopicProgressSchema.index({ userId: 1, topic: 1 }, { unique: true });

module.exports = mongoose.model("UserTopicProgress", userTopicProgressSchema);
