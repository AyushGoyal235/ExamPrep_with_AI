const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const mongoose = require("mongoose");
const Question = require("../models/Question");
const seedQuestions = require("../data/seedQuestions");

async function seedDatabase() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI in .env");
    process.exit(1);
  }

  try {
    console.log("Connecting to MongoDB for seeding...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected successfully.");

    console.log(`Starting idempotent upsert for ${seedQuestions.length} DSA questions...`);
    let upsertedCount = 0;

    for (const q of seedQuestions) {
      await Question.findOneAndUpdate(
        { slug: q.slug },
        { $set: q },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      upsertedCount++;
    }

    const totalInDb = await Question.countDocuments();
    const assessmentCount = await Question.countDocuments({ isAssessmentQuestion: true });

    console.log(`Successfully processed ${upsertedCount} questions.`);
    console.log(`Total questions in database: ${totalInDb}`);
    console.log(`Assessment questions available: ${assessmentCount}`);

    await mongoose.disconnect();
    console.log("Database disconnected cleanly. Seeding complete.");
    process.exit(0);
  } catch (error) {
    console.error("Seeding failed:", error);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  }
}

if (require.main === module) {
  seedDatabase();
}

module.exports = seedDatabase;
