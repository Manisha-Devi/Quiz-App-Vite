import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { buildBackup } from "./backup.js";

test("backup includes actual configured bank, counter, resources and additional data", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vn-backup-"));
  try {
    const dataDirectory = path.join(root, "data");
    const assetDirectory = path.join(root, "live-json");
    const resourceDirectory = path.join(root, "live-resources");
    await fs.mkdir(path.join(dataDirectory, "json"), { recursive: true });
    await fs.mkdir(assetDirectory);
    await fs.mkdir(path.join(resourceDirectory, "ID"), { recursive: true });
    await fs.writeFile(path.join(dataDirectory, "json", "old.json"), "old");
    await fs.writeFile(path.join(dataDirectory, "notes.txt"), "notes");
    await fs.writeFile(path.join(assetDirectory, "Bank.json"), '{"questions":[]}');
    await fs.writeFile(path.join(assetDirectory, ".serial-counter"), '{"serial":1}');
    await fs.writeFile(path.join(resourceDirectory, "ID", "image.png"), Buffer.from([1,2,3]));
    const zip = await buildBackup({ dataDirectory, assetDirectory, resourceDirectory });
    const parsed = await JSZip.loadAsync(await zip.generateAsync({ type: "nodebuffer" }));
    assert.equal(await parsed.file("data/json/.serial-counter").async("string"), '{"serial":1}');
    assert.equal(await parsed.file("data/json/Bank.json").async("string"), '{"questions":[]}');
    assert.deepEqual(await parsed.file("data/resources/ID/image.png").async("nodebuffer"), Buffer.from([1,2,3]));
    assert.equal(await parsed.file("data/notes.txt").async("string"), "notes");
    assert.equal(parsed.file("data/json/old.json"), null);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
