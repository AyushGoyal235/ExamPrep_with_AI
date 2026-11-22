const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: 2,
      maxlength: 60
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      index: true
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      select: false
    },
    // Personalized Onboarding & Profile Preferences
    goal: {
      type: String,
      enum: [
        "Placement preparation",
        "Internship preparation",
        "College examination",
        "Competitive programming",
        "DSA fundamentals"
      ],
      default: "Placement preparation"
    },
    level: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      default: "Beginner"
    },
    dailyHours: {
      type: Number,
      min: 1,
      max: 12,
      default: 2
    },
    targetDate: {
      type: Date,
      default: null
    },
    preferredLanguage: {
      type: String,
      enum: ["Java", "C++", "Python", "JavaScript", "C"],
      default: "Java"
    },
    studiedTopics: {
      type: [String],
      default: []
    },
    isOnboarded: {
      type: Boolean,
      default: false
    },
    hasCompletedAssessment: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
