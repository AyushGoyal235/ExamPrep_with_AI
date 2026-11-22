const mongoose = require("mongoose");

const assessmentDraftSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true
    },
    currentIndex: {
      type: Number,
      default: 0,
      min: 0
    },
    answers: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    questionTimes: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    totalSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    questionIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: []
    },
    optionOrders: [
      {
        questionId: {
          type: mongoose.Schema.Types.ObjectId,
          required: true
        },
        order: {
          type: [Number],
          default: []
        }
      }
    ],
    updatedAtDraft: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("AssessmentDraft", assessmentDraftSchema);
