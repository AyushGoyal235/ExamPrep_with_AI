const mongoose = require("mongoose");

const questionSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Question title is required"],
      trim: true,
      maxlength: 200
    },
    description: {
      type: String,
      required: [true, "Problem statement or prompt is required"]
    },
    topic: {
      type: String,
      required: [true, "Topic is required"],
      enum: [
        "Arrays",
        "Strings",
        "Hashing",
        "Binary Search",
        "Linked List",
        "Trees",
        "Graphs",
        "Dynamic Programming"
      ],
      index: true
    },
    difficulty: {
      type: String,
      required: [true, "Difficulty is required"],
      enum: ["Easy", "Medium", "Hard"],
      index: true
    },
    options: {
      type: [String],
      required: [true, "Four options are required"],
      validate: {
        validator: function (v) {
          return Array.isArray(v) && v.length === 4;
        },
        message: "A question must have exactly 4 options"
      }
    },
    correctAnswer: {
      type: Number,
      required: [true, "Correct answer index (0-3) is required"],
      min: 0,
      max: 3
    },
    explanation: {
      type: String,
      required: [true, "Detailed explanation is required"]
    },
    hints: {
      type: [String],
      default: []
    },
    tags: {
      type: [String],
      default: []
    },
    prerequisites: {
      type: [String],
      default: []
    },
    isAssessmentQuestion: {
      type: Boolean,
      default: false,
      index: true
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    }
  },
  { timestamps: true }
);

questionSchema.index({ topic: 1, difficulty: 1 });

module.exports = mongoose.model("Question", questionSchema);
