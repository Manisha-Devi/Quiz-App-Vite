import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const defaults = () => ({
  schemaVersion: 1, users: {}, sessions: {}, settings: {},
  quizHistory: {}, questionProgress: {}, bookmarks: {}, wrongQuestions: {},
  revision: {}, activeExams: {}, dailyActivity: {}, sync: {}
});

export async function openStudentDatabase(directory) {
  if (!directory || !path.isAbsolute(directory)) throw new Error("Absolute private database directory required");
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.chmod(directory, 0o700);
  const filename = path.join(directory, "students.json");
  const db = new Low(new JSONFile(filename), defaults());
  await db.read();
  if (db.data.schemaVersion !== 1) throw new Error("Unsupported student database schema");
  for (const key of Object.keys(defaults())) {
    if (key !== "schemaVersion" && (!db.data[key] || typeof db.data[key] !== "object" || Array.isArray(db.data[key]))) throw new Error("Invalid database collection: " + key);
  }
  await db.write();
  await fs.chmod(filename, 0o600);
  let queue = Promise.resolve();
  const serial = operation => {
    const pending = queue.then(operation);
    queue = pending.catch(() => {});
    return pending;
  };
  return {
    read: () => serial(() => structuredClone(db.data)),
    transact: operation => serial(async () => {
      const previous = db.data;
      const draft = structuredClone(previous);
      const result = await operation(draft);
      const output = structuredClone(result);
      db.data = structuredClone(draft);
      try { await db.write(); } catch (error) { db.data = previous; throw error; }
      return output;
    }),
    backup: () => serial(async () => {
      const folder = path.join(directory, "backups");
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      const target = path.join(folder, "students-" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID() + ".json");
      const temporary = target + ".tmp";
      try {
        await fs.writeFile(temporary, JSON.stringify(db.data, null, 2), { flag: "wx", mode: 0o600 });
        await fs.rename(temporary, target);
      } finally { await fs.rm(temporary, { force: true }); }
      return target;
    })
  };
}
