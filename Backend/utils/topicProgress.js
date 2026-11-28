const TOPIC_NAMES = [
  "Arrays",
  "Strings",
  "Hashing",
  "Binary Search",
  "Linked List",
  "Trees",
  "Graphs",
  "Dynamic Programming"
];

function normalizeTopicName(topic) {
  const normalized = String(topic || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

  if (["dp", "dynamic programming", "dynamicprogramming"].includes(normalized)) {
    return "dynamic programming";
  }
  if (["tree", "trees"].includes(normalized)) {
    return "trees";
  }
  return normalized;
}

function canonicalTopicName(topic) {
  const normalized = normalizeTopicName(topic);
  return TOPIC_NAMES.find((name) => normalizeTopicName(name) === normalized) || null;
}

function finiteScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function aggregatePracticeAttempts(attempts) {
  const aggregate = new Map();
  for (const attempt of attempts || []) {
    const topic = canonicalTopicName(attempt.topic);
    if (!topic) continue;
    if (!aggregate.has(topic)) {
      aggregate.set(topic, {
        topic,
        total: 0,
        correct: 0,
        solvedQuestionIds: new Set()
      });
    }
    const row = aggregate.get(topic);
    row.total++;
    if (attempt.correct) {
      row.correct++;
      if (attempt.questionId) row.solvedQuestionIds.add(attempt.questionId.toString());
    }
  }

  for (const row of aggregate.values()) {
    row.accuracy = row.total ? Math.round((row.correct / row.total) * 100) : 0;
    row.totalSolved = row.solvedQuestionIds.size;
  }
  return aggregate;
}

function mergeProgressRows(rows) {
  const merged = new Map();
  for (const row of rows || []) {
    const topic = canonicalTopicName(row.topic);
    if (!topic) continue;
    const existing = merged.get(topic);
    if (!existing) {
      merged.set(topic, {
        ...row,
        topic
      });
      continue;
    }
    if ((row.updatedAt || 0) >= (existing.updatedAt || 0)) {
      merged.set(topic, { ...existing, ...row, topic });
    }
  }
  return merged;
}

function latestBaselineByTopic(assessment) {
  const baselines = new Map();
  for (const row of assessment?.topicWiseResults || []) {
    const topic = canonicalTopicName(row.topic);
    if (!topic) continue;
    const total = finiteScore(row.total) ?? 0;
    const correct = finiteScore(row.correct) ?? 0;
    baselines.set(topic, {
      topic,
      total,
      correct,
      accuracy: finiteScore(row.accuracy),
      initialMastery: correct === 0
        ? 0
        : baselineMastery(correct, total).initialMastery
    });
  }
  return baselines;
}

function baselineMastery(correct, total) {
  const safeCorrect = Math.max(0, Number(correct) || 0);
  const safeTotal = Math.max(1, Number(total) || 1);
  const accuracy = Math.round((safeCorrect / safeTotal) * 100);
  return {
    accuracy,
    initialMastery: safeCorrect === 0
      ? 0
      : Math.min(100, Math.round(accuracy * 0.75 + 15))
  };
}

function topicMasteryScore(progress, practice, baseline) {
  if ((practice?.total || 0) > 0) {
    return finiteScore(progress?.masteryScore)
      ?? finiteScore(baseline?.initialMastery)
      ?? 0;
  }
  return finiteScore(baseline?.initialMastery) ?? 0;
}

function practiceMastery(previousScore, isCorrect, difficulty) {
  const diffMultiplier = difficulty === "Hard"
    ? 1.5
    : difficulty === "Medium"
      ? 1.25
      : 1.0;
  const scoreDelta = isCorrect
    ? Math.round(5 * diffMultiplier)
    : -Math.round(3 * diffMultiplier);
  return Math.max(0, Math.min(100, Number(previousScore) + scoreDelta));
}

module.exports = {
  TOPIC_NAMES,
  normalizeTopicName,
  canonicalTopicName,
  finiteScore,
  aggregatePracticeAttempts,
  mergeProgressRows,
  latestBaselineByTopic,
  baselineMastery,
  topicMasteryScore,
  practiceMastery
};
