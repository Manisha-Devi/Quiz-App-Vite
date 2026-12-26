import express from "express";
import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword, newSessionToken, digestSessionToken } from "./studentSecurity.js";

export function createStudentAuthRouter(db, { sendMail } = {}) {
  const router = express.Router();
  const attempts = new Map();
  const fail = (res, status, error) => res.status(status).json({error});
  const emailOf = value => typeof value === "string" ? value.trim().toLowerCase() : "";
  const publicUser = u => ({id:u.id,name:u.name,email:u.email,verified:u.verified});
  router.use((_req,res,next)=>{res.set("Cache-Control","no-store");next();});
  const limit = (req,res,next) => {
    const now=Date.now(), key=req.ip;
    for(const [k,v] of attempts) if(v.until<=now) attempts.delete(k);
    if(!attempts.has(key) && attempts.size>=10000) return fail(res,429,"Try again later.");
    const entry=attempts.get(key)||{count:0,until:now+60000};
    attempts.set(key,entry);
    if(++entry.count>5) return fail(res,429,"Try again later.");
    next();
  };
  const session = (data,userId,remember) => {
    const token=newSessionToken();
    const expiresAt=Date.now()+(remember?30:1)*86400000;
    for(const [id,s] of Object.entries(data.sessions)) if(s.expiresAt<=Date.now()) delete data.sessions[id];
    data.sessions[digestSessionToken(token)]={userId,expiresAt,deviceId:randomUUID(),createdAt:Date.now()};
    return {token,expiresAt};
  };
  router.post("/register",limit,async(req,res)=>{
    const {name,password,remember}=req.body||{};
    const email=emailOf(req.body?.email);
    if(typeof name!=="string"||!name.trim()||name.length>100||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||typeof password!=="string"||password.length<12||password.length>256) return fail(res,400,"Invalid registration details.");
    const passwordHash=await hashPassword(password);
    const result=await db.transact(data=>{
      if(Object.values(data.users).some(u=>u.email===email)) return null;
      const user={id:randomUUID(),name:name.trim(),email,passwordHash,verified:false,createdAt:Date.now()};
      data.users[user.id]=user;
      return {user:publicUser(user),...session(data,user.id,remember===true)};
    });
    if(!result) return fail(res,409,"Account already exists.");
    res.status(201).json(result);
  });
  router.post("/login",limit,async(req,res)=>{
    const email=emailOf(req.body?.email), password=req.body?.password;
    const snapshot=await db.read();
    const user=Object.values(snapshot.users).find(u=>u.email===email);
    if(!user||!await verifyPassword(password,user.passwordHash)) return fail(res,401,"Invalid email or password.");
    const result=await db.transact(data=>{
      const current=data.users[user.id];
      if(!current||current.passwordHash!==user.passwordHash) return null;
      return {user:publicUser(current),...session(data,user.id,req.body?.remember===true)};
    });
    if(!result) return fail(res,401,"Invalid email or password.");
    res.json(result);
  });
  // Store only token digests; tokens are single-use and expire.
  const issueLink = purpose => async(req,res)=>{
    if(!sendMail) return fail(res,503,"Email service unavailable.");
    const email=emailOf(req.body?.email);
    const token=newSessionToken();
    const recipient=await db.transact(data=>{
      const u=Object.values(data.users).find(u=>u.email===email);
      if(!u || (purpose==="verify" && u.verified)) return null;
      u[purpose+"Token"]={digest:digestSessionToken(token),expiresAt:Date.now()+1800000};
      return u.email;
    });
    if(recipient) {
      try { await sendMail({email:recipient,purpose,token}); }
      catch { console.error("Student email delivery failed"); }
    }
    res.json({message:"If eligible, an email will be sent."});
  };
  router.post("/request-verification",limit,issueLink("verify"));
  router.post("/forgot-password",limit,issueLink("reset"));
  router.post("/verify-email",limit,async(req,res)=>{
    const token=req.body?.token;
    if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token)) return fail(res,400,"Invalid token.");
    const digest=digestSessionToken(token);
    const ok=await db.transact(data=>{
      const u=Object.values(data.users).find(u=>u.verifyToken?.digest===digest&&u.verifyToken.expiresAt>Date.now());
      if(!u) return false;
      u.verified=true;delete u.verifyToken;return true;
    });
    if(!ok) return fail(res,400,"Invalid or expired token.");
    res.json({verified:true});
  });
  router.post("/reset-password",limit,async(req,res)=>{
    const {token,password}=req.body||{};
    if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token)||typeof password!=="string"||password.length<12||password.length>256) return fail(res,400,"Invalid reset details.");
    const digest=digestSessionToken(token);
    const hash=await hashPassword(password);
    const ok=await db.transact(data=>{
      const u=Object.values(data.users).find(u=>u.resetToken?.digest===digest&&u.resetToken.expiresAt>Date.now());
      if(!u) return false;
      u.passwordHash=hash;delete u.resetToken;
      for(const [key,s] of Object.entries(data.sessions)) if(s.userId===u.id) delete data.sessions[key];
      return true;
    });
    if(!ok) return fail(res,400,"Invalid or expired token.");
    res.sendStatus(204);
  });
  router.use(async(req,res,next)=>{
    const match=/^Bearer ([a-f0-9]{64})$/.exec(req.get("Authorization")||"");
    if(!match) return fail(res,401,"Login required.");
    const key=digestSessionToken(match[1]), data=await db.read(), s=data.sessions[key];
    if(!s||s.expiresAt<=Date.now()||!data.users[s.userId]) return fail(res,401,"Session expired.");
    req.student={id:s.userId,sessionKey:key,user:publicUser(data.users[s.userId])};
    next();
  });
  router.get("/me",(req,res)=>res.json({user:req.student.user}));
  router.post("/profile",async(req,res)=>{
    const name=req.body?.name;
    if(typeof name!=="string"||!name.trim()||name.length>100) return fail(res,400,"Invalid name.");
    const user=await db.transact(data=>{
      const u=data.users[req.student.id];u.name=name.trim();return publicUser(u);
    });
    res.json({user});
  });
  const defaults={practice:true,drawing:false,shuffle:true,retry:false,dark:false,bold:false};
  router.get("/settings",async(req,res)=>{
    const data=await db.read();
    res.json({settings:{...defaults,...data.settings[req.student.id]}});
  });
  router.post("/settings",async(req,res)=>{
    const patch=req.body;
    if(!patch||typeof patch!=="object"||Array.isArray(patch)||Object.entries(patch).some(([k,v])=>!Object.hasOwn(defaults,k)||typeof v!=="boolean")) return fail(res,400,"Invalid settings.");
    const settings=await db.transact(data=>{
      const next={...defaults,...data.settings[req.student.id],...patch};
      data.settings[req.student.id]=next;return next;
    });
    res.json({settings});
  });
  router.post("/remove-device",async(req,res)=>{
    await db.transact(data=>{
      for(const [key,s] of Object.entries(data.sessions)) if(s.userId===req.student.id&&key!==req.student.sessionKey&&s.deviceId===req.body?.id) delete data.sessions[key];
    });
    res.sendStatus(204);
  });
  router.get("/devices",async(req,res)=>{
    const data=await db.read();
    res.json({devices:Object.entries(data.sessions).filter(([,s])=>s.userId===req.student.id&&s.expiresAt>Date.now()).map(([id,s])=>({id:s.deviceId,current:id===req.student.sessionKey,expiresAt:s.expiresAt,createdAt:s.createdAt}))});
  });
  router.post("/logout-other-devices",async(req,res)=>{
    await db.transact(data=>{
      for(const [key,s] of Object.entries(data.sessions)) if(s.userId===req.student.id&&key!==req.student.sessionKey) delete data.sessions[key];
    });
    res.sendStatus(204);
  });
  router.post("/logout",async(req,res)=>{
    await db.transact(data=>{delete data.sessions[req.student.sessionKey];});
    res.sendStatus(204);
  });
  return router;
}
