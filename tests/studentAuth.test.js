import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { createStudentAuthRouter } from "../server/studentAuth.js";
test("registration, verification, reset and revoked sessions",async()=>{
 let data={users:{},sessions:{}};
 const db={read:async()=>structuredClone(data),transact:async fn=>{const draft=structuredClone(data);const result=await fn(draft);data=draft;return result;}};
 const mail=[];
 const app=express();app.use(express.json());app.use("/auth",createStudentAuthRouter(db,{sendMail:async m=>mail.push(m)}));
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");
 const base="http://127.0.0.1:"+server.address().port+"/auth";
 const post=(route,body)=>fetch(base+route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 try{
 const email="student@example.com",password="long-test-password";
 const registration=await post("/register",{email,password,name:"Student"});
 assert.equal(registration.status,201);
 const {token,user}=await registration.json();
 assert.equal(user.verified,false);assert.equal(user.passwordHash,undefined);
 assert.equal((await post("/request-verification",{email})).status,200);
 assert.equal((await post("/verify-email",{token:mail[0].token})).status,200);
 assert.equal((await post("/forgot-password",{email})).status,200);
 assert.equal((await post("/reset-password",{token:mail[1].token,password:"new-long-password"})).status,204);
 assert.equal((await fetch(base+"/me",{headers:{Authorization:"Bearer "+token}})).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
