const mongoose = require("mongoose");

const leetCodeProgressSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    slug: {
      type: String,
      required: true,
      trim: true
    },
    title: {
      type: String,
      required: true
    },
    topic: {
      type: String,
      required: true
    },
    difficulty: {
      type: String,
      enum: ["Easy", "Medium", "Hard"],
      required: true
    },
    url: {
      type: String,
      required: true
    },
    status: {
      type: String,
      enum: ["pending", "solved"],
      default: "pending",
      index: true
    }
  },
  { timestamps: true }
);

leetCodeProgressSchema.index({ userId: 1, slug: 1 }, { unique: true });

module.exports = mongoose.model("LeetCodeProgress", leetCodeProgressSchema);
