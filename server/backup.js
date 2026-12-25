import fs from "node:fs/promises";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import JSZip from "jszip";

const digest = value => createHash("sha256").update(value).digest();

export async function buildBackup({ dataDirectory, assetDirectory, resourceDirectory }) {
  const zip = new JSZip();
  zip.folder("data");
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
      if (entry.name.includes("\\")) throw new Error("Invalid backup filename");
      const source = path.join(directory, entry.name);
      const dest = target + "/" + entry.name;
      if (entry.isSymbolicLink()) throw new Error("Symbolic links are not supported in backups");
      if (entry.isDirectory()) { await walk(source, dest); continue; }
      if (!entry.isFile()) throw new Error("Unsupported backup file type");
      const stat = await fs.lstat(source);
      if (!stat.isFile()) throw new Error("Invalid backup file");
      const stream = Readable.from((async function* () {
        const file = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
        try {
          if (!(await file.stat()).isFile()) throw new Error("Invalid backup file");
          for await (const chunk of file.createReadStream({ autoClose: false })) yield chunk;
        } finally { await file.close(); }
      })(), { objectMode: false });
      zip.file(dest, stream, { date: stat.mtime });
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
    if (!password || password.length < 8) return response.status(503).json({ error: "Backup is disabled until an admin password of at least 8 characters is configured." });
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

      const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const stamp = ["year","month","day"].map(key => date.find(p => p.type === key).value).join("-");
      await withSnapshot(async () => {
        const zip = await buildBackup({ dataDirectory, assetDirectory, resourceDirectory });
        if (response.destroyed) return;
        response.attachment("VidyaNeer_Backup_" + stamp + ".zip");
        response.type("application/zip");
        await pipeline(zip.generateNodeStream({ streamFiles: true, compression: "DEFLATE", compressionOptions: { level: 3 } }), response);
      });
    } catch (error) {
      if (!response.headersSent && !response.destroyed) next(error);
      else console.error("Backup stream interrupted:", error.message);
    }
    finally { busy = false; }
  };
}
