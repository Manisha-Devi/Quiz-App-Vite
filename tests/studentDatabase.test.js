import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openStudentDatabase, privateStudentDirectory } from "../server/studentDatabase.js";
import { hashPassword, verifyPassword, newSessionToken, digestSessionToken } from "../server/studentSecurity.js";
test("serialized writes, rollback, persistence and backup", async () => {
 const dir = await fs.mkdtemp(path.join(os.tmpdir(),"vidyaneer-"));
 try {
  const db = await openStudentDatabase(dir);
  await Promise.all(Array.from({length:20},()=>db.transact(d=>{d.dailyActivity.count=(d.dailyActivity.count||0)+1;})));
  await assert.rejects(db.transact(d=>{d.dailyActivity.count=0;throw Error("abort");}));
  assert.equal((await db.read()).dailyActivity.count,20);
  const backup=await db.backup();
  assert.equal(JSON.parse(await fs.readFile(backup,"utf8")).dailyActivity.count,20);
  const reopened=await openStudentDatabase(dir);
  assert.equal((await reopened.read()).dailyActivity.count,20);
 } finally {await fs.rm(dir,{recursive:true,force:true});}
});
test("password and session primitives",async()=>{
 const password="test-password-123";
 const hash=await hashPassword(password);
 assert.notEqual(hash,password);
 assert.equal(await verifyPassword(password,hash),true);
 assert.equal(await verifyPassword("wrong",hash),false);
 const token=newSessionToken();
 assert.equal(token.length,64);
 assert.notEqual(digestSessionToken(token),token);
});

test("private student storage rejects overlapping roots and unsafe file links",async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),"vn-private-"));
 try{
  const bank=path.join(dir,"bank"),student=path.join(dir,"student"),alias=path.join(dir,"alias");
  await fs.mkdir(bank);await fs.symlink(bank,alias,"dir");
  await assert.rejects(privateStudentDirectory(path.join(alias,"students"),[bank]),/must be separate/);
  await assert.rejects(privateStudentDirectory(dir,[bank]),/must be separate/);
  assert.equal(await privateStudentDirectory(student,[bank]),path.join(await fs.realpath(dir),"student"));
  await fs.mkdir(student);
  const external=path.join(bank,"data.json");await fs.writeFile(external,"{}");
  const file=path.join(student,"students.json");
  await fs.symlink(external,file);
  await assert.rejects(openStudentDatabase(student),/Invalid private database entry/);
  await fs.unlink(file);
  await fs.link(external,file);
  await assert.rejects(openStudentDatabase(student),/Invalid private database entry/);
  await fs.unlink(file);
  const db=await openStudentDatabase(student);
  await fs.symlink(bank,path.join(student,"backups"),"dir");
  await assert.rejects(db.backup(),/Invalid private database entry/);
  assert.equal(await fs.readFile(external,"utf8"),"{}");
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
