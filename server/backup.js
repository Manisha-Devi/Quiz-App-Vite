import fs from "node:fs/promises";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import JSZip from "jszip";

const MAX_BYTES = 128 * 1024 * 1024;
const MAX_ENTRIES = 20000;
const digest = value => createHash("sha256").update(value).digest();

export async function buildBackup({ dataDirectory, assetDirectory, resourceDirectory }) {
  const zip = new JSZip();
  zip.folder("data");
  let bytes = 0;
  let count = 0;
  async function walk(directory, target, { optional = false, skip = [] } = {}) {
    let entries;
    try {
      const stat = await fs.lstat(directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Invalid backup directory");
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (optional && error.code === "ENOENT") { zip.folder(target); return; }
      throw error;
    }
    zip.folder(target);
    for (const entry of entries.sort((a,b) => a.name.localeCompare(b.name))) {
      if (skip.includes(entry.name)) continue;
      if (++count > MAX_ENTRIES) throw Object.assign(new Error("Backup entry limit exceeded."), { status: 413 });
      if (entry.name.includes("\\")) throw new Error("Invalid backup filename");
      const source = path.join(directory, entry.name);
      const dest = target + "/" + entry.name;
      if (entry.isSymbolicLink()) throw new Error("Symbolic links are not supported in backups");
      if (entry.isDirectory()) { await walk(source, dest); continue; }
      if (!entry.isFile()) throw new Error("Unsupported backup file type");
      const file = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      try {
        const stat = await file.stat();
        if (!stat.isFile()) throw new Error("Invalid backup file");
        if (stat.size > MAX_BYTES - bytes) throw Object.assign(new Error("Backup exceeds 128 MiB limit."), { status: 413 });
        const data = await file.readFile();
        bytes += data.length;
        if (bytes > MAX_BYTES) throw Object.assign(new Error("Backup exceeds 128 MiB limit."), { status: 413 });
        zip.file(dest, data, { date: stat.mtime });
      } finally { await file.close(); }
    }
  }
  await walk(dataDirectory, "data", { optional: true, skip: ["json", "resources"] });
  await walk(assetDirectory, "data/json");
  await walk(resourceDirectory, "data/resources", { optional: true });
  return zip;
}

export function createBackupHandler({ dataDirectory, assetDirectory, resourceDirectory, withSnapshot }) {
  let busy = false;
  return async (request, response, next) => {
    response.set("Cache-Control", "no-store, private");
    response.set("X-Content-Type-Options", "nosniff");
    response.set("X-Robots-Tag", "noindex, nofollow");
    const password = process.env.BACKUP_PASSWORD;
    if (!password || password.length < 16) return response.status(503).json({ error: "Backup is disabled until a strong admin password is configured." });
    const username = process.env.BACKUP_USERNAME || "admin";
    const header = request.get("Authorization") || "";
    let credentials = "";
    if (header.length <= 4096 && /^Basic /i.test(header)) credentials = Buffer.from(header.slice(6), "base64").toString("utf8");
    if (!timingSafeEqual(digest(credentials), digest(username + ":" + password))) {
      response.set("WWW-Authenticate", 'Basic realm="Vidya Neer Backup", charset="UTF-8"');
      return response.status(401).json({ error: "Admin authentication required." });
    }
    if (busy) return response.status(429).json({ error: "A backup is already running." });
    busy = true;
    try {
      const zip = await withSnapshot(() => buildBackup({ dataDirectory, assetDirectory, resourceDirectory }));
      const archive = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 3 } });
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const stamp = ["year","month","day"].map(key => date.find(p => p.type === key).value).join("-");
      response.attachment("VidyaNeer_Backup_" + stamp + ".zip");
      response.type("application/zip").send(archive);
    } catch (error) { next(error); }
    finally { busy = false; }
  };
}
