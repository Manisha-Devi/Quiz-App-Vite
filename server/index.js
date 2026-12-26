import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import express from "express";
import { openStudentDatabase } from "./studentDatabase.js";
import { createStudentAuthRouter } from "./studentAuth.js";
import { createStudentMailer } from "./studentMailer.js";
import { createQuestionBankService } from "./questionBank.js";
import { createBackupHandler } from "./backup.js";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const dataDirectory = path.join(projectRoot, "server", "data");
const bundledJsonDirectory = process.env.QUESTION_BANK_DIR || path.join(dataDirectory, "json");
const resourceDirectory = process.env.QUESTION_RESOURCE_DIR || path.join(dataDirectory, "resources");
await fs.mkdir(bundledJsonDirectory, { recursive: true });

const questionBank = createQuestionBankService({
  assetDirectory: bundledJsonDirectory,
  resourceDirectory,
});

const app = express();
app.disable("x-powered-by");
const allowedOrigins = new Set((process.env.CORS_ORIGINS || "")
  .split(",").map(value => value.trim()).filter(Boolean));
app.use("/api", (request, response, next) => {
  const origin = request.get("Origin");
  response.vary("Origin");
  if (origin && allowedOrigins.has(origin)) {
    response.set("Access-Control-Allow-Origin", origin);
    response.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (request.method === "OPTIONS") return response.sendStatus(204);
  } else if (origin && request.method === "OPTIONS") {
    return response.sendStatus(403);
  }
  next();
});
app.use(express.json({ limit: "15mb" }));

// Opt-in only: use a private persistent directory outside the question-bank backup tree.
if (process.env.STUDENT_DB_DIR) {
  const privateDir = path.resolve(process.env.STUDENT_DB_DIR);
  for (const root of [dataDirectory, bundledJsonDirectory, resourceDirectory]) {
    const relative = path.relative(path.resolve(root), privateDir);
    if (!relative || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))) throw new Error("Student database must be outside question-bank backup directories");
  }
  const studentDb = await openStudentDatabase(privateDir);
  app.use("/api/auth", createStudentAuthRouter(studentDb, { sendMail: createStudentMailer(), lookupQuestions: questionBank.lookupQuestions }));
  if (process.env.STUDENT_AUTO_BACKUP === "true") {
    const backup = () => studentDb.backup().catch(() => console.error("Student backup failed"));
    await backup();
    setInterval(backup, 86400000).unref();
  }
}

app.get("/api/health", (_request, response) => {
  response.set("Cache-Control", "no-store");
  response.json({ ok: true, questionBankSchema: 2 });
});

app.get("/api/backup/download", createBackupHandler({ dataDirectory, assetDirectory: bundledJsonDirectory, resourceDirectory, withSnapshot: questionBank.withSnapshot }));

app.get("/api/question-bank", async (_request, response) => {
  response.set("Cache-Control", "no-store");
  response.json({ schemaVersion: 2, files: await questionBank.listFiles() });
});

app.post("/api/question-bank/import-bundled", async (_request, response) => {
  const result = await questionBank.importBundledFiles();
  if (result.imported === 0 && result.errors.length > 0) {
    response.status(422).json(result);
    return;
  }
  response.json(result);
});

app.post("/api/question-bank/import", async (request, response) => {
  const result = await questionBank.importUploadedFiles(request.body?.files);
  if (result.imported === 0 && result.errors.length > 0) {
    response.status(422).json(result);
    return;
  }
  response.json(result);
});

app.post("/api/question-bank/select", async (request, response) => {
  const result = await questionBank.selectQuestions(request.body?.files);
  response.json(result);
});

app.use((error, _request, response, next) => {
  console.error("Server request failed:", error);
  if (response.headersSent) {
    next(error);
    return;
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  response.status(status).json({
    error: status >= 500 ? "Server request failed." : error.message,
  });
});

const port = Number(process.env.PORT) || 5000;


app.listen(port, "0.0.0.0", () => {
  console.log(
    `Quiz backend API listening on port ${port}`,
  );
});
