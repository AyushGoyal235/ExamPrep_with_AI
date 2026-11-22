const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

const routePath = path.resolve(__dirname, "../routes/mentorRoutes.js");
const originalLoad = Module._load;
const original = {
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL,
  fetch: global.fetch,
  setTimeout: global.setTimeout,
  random: Math.random,
  info: console.info,
  warn: console.warn,
  error: console.error
};
const logs = [];
const delays = [];
const requests = [];

Module._load = function (request, parent, isMain) {
  if (parent && path.resolve(parent.filename) === routePath) {
    if (request === "../models") return { User: {}, UserTopicProgress: {} };
    if (request === "../middleware/authMiddleware") {
      return { protect: (req, res, next) => next() };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

process.env.GEMINI_API_KEY = "test-only-fake-key";
process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
Math.random = () => 0.5;
global.setTimeout = (callback, delay, ...args) => {
  if (delay === 20000) return original.setTimeout(callback, delay, ...args);
  delays.push(delay);
  return original.setTimeout(callback, 0, ...args);
};
console.info = console.warn = console.error = (...parts) => logs.push(parts.join(" "));

const router = require("../routes/mentorRoutes");
const route = router.stack.find((layer) => layer.route?.path === "/message").route;
const handler = route.stack[route.stack.length - 1].handle;

function providerResponse(status, message, answer = "") {
  const body = status >= 200 && status < 300
    ? { candidates: [{ content: { parts: [{ text: answer }] } }] }
    : { error: { message } };
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body)
  };
}

async function submit(message = "Hello") {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    }
  };
  await handler({ body: { message, history: [] }, user: { _id: "mock-user" } }, res);
  return res;
}

async function runTests() {
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1
      ? providerResponse(503, "This model is currently experiencing high demand.")
      : providerResponse(200, "", "Hello from Gemini.");
  };
  let res = await submit();
  assert.equal(res.body.data.answer, "Hello from Gemini.");
  assert.equal(requests.length, 2, "503 recovery should use at most one retry");
  assert(requests.every(({ url }) =>
    url.includes("/models/gemini-3.5-flash-lite:generateContent")
  ));
  const requestBody = JSON.parse(requests[0].options.body);
  assert.equal(requestBody.contents[0].parts[0].text, "Hello");
  assert.deepEqual(requestBody.generationConfig.thinkingConfig, { thinkingLevel: "minimal" });
  assert.deepEqual(delays.splice(0), [750]);

  requests.length = 0;
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return providerResponse(503, "This model is currently experiencing high demand.");
  };
  res = await submit();
  assert.equal(requests.length, 2);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, "GEMINI_OVERLOADED");
  assert.match(res.body.message, /high demand/i);
  delays.splice(0);

  requests.length = 0;
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1
      ? providerResponse(429, "Resource exhausted: quota exceeded.")
      : providerResponse(200, "", "Recovered after quota response.");
  };
  res = await submit();
  assert.equal(requests.length, 2);
  assert.equal(res.body.data.answer, "Recovered after quota response.");
  delays.splice(0);

  requests.length = 0;
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1
      ? providerResponse(500, "Temporary server error.")
      : providerResponse(200, "", "Recovered after server error.");
  };
  res = await submit();
  assert.equal(requests.length, 1, "other 5xx statuses are not retried");
  assert.equal(res.body.code, "GEMINI_UNAVAILABLE");

  for (const [status, message, code] of [
    [400, "Invalid request.", "GEMINI_REQUEST_FAILED"],
    [400, "API key not valid.", "INVALID_API_KEY"],
    [403, "Permission denied.", "API_PERMISSION"],
    [503, "API key not valid.", "INVALID_API_KEY"]
  ]) {
    requests.length = 0;
    global.fetch = async (url, options) => {
      requests.push({ url, options });
      return providerResponse(status, message);
    };
    res = await submit();
    assert.equal(requests.length, 1, `${status} ${message} must not be retried`);
    assert.equal(res.body.code, code);
  }

  assert(logs.some((line) =>
    line.includes("status=503") && line.includes("experiencing high demand")
  ));
  assert(logs.every((line) => !line.includes("test-only-fake-key")));
  assert(requests.every(({ options }) =>
    options.headers["x-goog-api-key"] === "test-only-fake-key"
  ));
}

runTests()
  .then(() => console.log("Gemini retry tests passed without database or external API access."))
  .catch((error) => {
    console.error = original.error;
    console.error(error.stack || error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    Module._load = originalLoad;
    if (original.apiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = original.apiKey;
    if (original.model === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = original.model;
    global.fetch = original.fetch;
    global.setTimeout = original.setTimeout;
    Math.random = original.random;
    console.info = original.info;
    console.warn = original.warn;
    console.error = original.error;
  });
