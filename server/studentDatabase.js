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

// Resolve existing ancestors before creating a path, including symlink aliases.
async function resolvedPath(value) {
  const absolute=path.resolve(value);
  try{return await fs.realpath(absolute);}
  catch(error){
    if(error.code!=="ENOENT")throw error;
    const parent=path.dirname(absolute);
    if(parent===absolute)throw error;
    // Do not treat a dangling symlink as an ordinary missing directory.
    const stat=await fs.lstat(absolute).catch(e=>{if(e.code==="ENOENT")return null;throw e;});
    if(stat?.isSymbolicLink())throw new Error("Invalid database or backup path");
    return path.join(await resolvedPath(parent),path.basename(absolute));
  }
}
const contains=(root,target)=>{
  const relative=path.relative(root,target);
  return !relative||(!path.isAbsolute(relative)&&relative!==".."&&!relative.startsWith(".."+path.sep));
};
export async function privateStudentDirectory(directory,excludedRoots){
  const candidate=await resolvedPath(directory);
  for(const root of excludedRoots){
    const excluded=await resolvedPath(root);
    if(contains(excluded,candidate)||contains(candidate,excluded))throw new Error("Student database must be separate from question-bank backup directories");
  }
  return candidate;
}
async function rejectUnsafeEntry(filename,directory=false){
  const stat=await fs.lstat(filename).catch(e=>{if(e.code==="ENOENT")return null;throw e;});
  if(stat&&(stat.isSymbolicLink()||!(directory?stat.isDirectory():stat.isFile())||(!directory&&stat.nlink!==1)))throw new Error("Invalid private database entry");
}
export async function openStudentDatabase(directory) {
  if (!directory || !path.isAbsolute(directory)) throw new Error("Absolute private database directory required");
  await rejectUnsafeEntry(directory,true);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.chmod(directory, 0o700);
  const filename = path.join(directory, "students.json");
  await rejectUnsafeEntry(filename);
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
      await rejectUnsafeEntry(folder,true);
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      await fs.chmod(folder,0o700);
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
