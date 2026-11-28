const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const User = require("../models/User");

const router = express.Router();

function formatProfile(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    goal: user.goal || "Placement preparation",
    level: user.level || "Beginner",
    dailyHours: user.dailyHours || 2,
    targetDate: user.targetDate || null,
    preferredLanguage: user.preferredLanguage || "Java",
    studiedTopics: user.studiedTopics || [],
    isOnboarded: Boolean(user.isOnboarded),
    hasCompletedAssessment: Boolean(user.hasCompletedAssessment),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

function parseTargetDate(value) {
  if (typeof value !== "string") return null;

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = new Date(dateOnly ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(parsed.getTime())) return null;
  if (dateOnly && parsed.toISOString().slice(0, 10) !== value) return null;
  return parsed;
}

// GET /api/users/me - Get authenticated student profile
router.get("/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile retrieved successfully.",
      data: formatProfile(user)
    });
  } catch (error) {
    console.error("Get user profile error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while retrieving profile."
    });
  }
});

// PUT /api/users/me - Update authenticated student profile
router.put("/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    const {
      name,
      goal,
      level,
      dailyHours,
      targetDate,
      preferredLanguage,
      studiedTopics,
      isOnboarded
    } = req.body;

    // Validate Name
    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 60) {
        return res.status(400).json({
          success: false,
          message: "Name must be between 2 and 60 characters."
        });
      }
      user.name = name.trim();
    }

    // Validate Goal
    const allowedGoals = [
      "Placement preparation",
      "Internship preparation",
      "College examination",
      "Competitive programming",
      "DSA fundamentals"
    ];
    if (goal !== undefined) {
      if (!allowedGoals.includes(goal)) {
        return res.status(400).json({
          success: false,
          message: `Goal must be one of: ${allowedGoals.join(", ")}`
        });
      }
      user.goal = goal;
    }

    // Validate Level
    const allowedLevels = ["Beginner", "Intermediate", "Advanced"];
    if (level !== undefined) {
      if (!allowedLevels.includes(level)) {
        return res.status(400).json({
          success: false,
          message: `Level must be one of: ${allowedLevels.join(", ")}`
        });
      }
      user.level = level;
    }

    // Validate Daily Hours
    if (dailyHours !== undefined) {
      const hoursNum = Number(dailyHours);
      if (isNaN(hoursNum) || hoursNum < 1 || hoursNum > 12) {
        return res.status(400).json({
          success: false,
          message: "Daily study hours must be a number between 1 and 12."
        });
      }
      user.dailyHours = hoursNum;
    }

    // Validate Target Date
    if (targetDate !== undefined) {
      if (targetDate === null || targetDate === "") {
        user.targetDate = null;
      } else {
        const parsed = parseTargetDate(targetDate);
        if (!parsed) {
          return res.status(400).json({
            success: false,
            message: "Invalid target date format."
          });
        }
        user.targetDate = parsed;
      }
    }

    // Validate Preferred Language
    const allowedLanguages = ["Java", "C++", "Python", "JavaScript", "C"];
    if (preferredLanguage !== undefined) {
      if (!allowedLanguages.includes(preferredLanguage)) {
        return res.status(400).json({
          success: false,
          message: `Preferred language must be one of: ${allowedLanguages.join(", ")}`
        });
      }
      user.preferredLanguage = preferredLanguage;
    }

    // Validate Studied Topics
    if (studiedTopics !== undefined) {
      if (!Array.isArray(studiedTopics)) {
        return res.status(400).json({
          success: false,
          message: "Studied topics must be an array of topic names."
        });
      }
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
      user.studiedTopics = studiedTopics.filter((t) => typeof t === "string" && validTopics.includes(t));
    }

    if (isOnboarded !== undefined) {
      user.isOnboarded = Boolean(isOnboarded);
    }

    // Explicitly reject tampering with security-critical fields
    // (Email, password, and _id cannot be changed via PUT /api/users/me)
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: formatProfile(user)
    });
  } catch (error) {
    console.error("Update user profile error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while updating profile."
    });
  }
});

module.exports = router;
