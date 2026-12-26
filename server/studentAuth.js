import express from "express";
import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword, newSessionToken, digestSessionToken } from "./studentSecurity.js";

export function createStudentAuthRouter(db, { sendMail, lookupQuestions } = {}) {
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
  // Student-owned records; never accept a user ID from the client.
  const validId = id => typeof id==="string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id) && id!=="prototype" && !Object.hasOwn(Object.prototype,id);
  // Bank IDs contain two SHA-256 hex digests plus an occurrence suffix. Keep attempt IDs separately bounded.
  const validQuestionId = id => typeof id==="string" && /^[a-zA-Z0-9_-]{1,192}$/.test(id) && id!=="prototype" && !Object.hasOwn(Object.prototype,id);
  router.get("/study",async(req,res)=>{
    let data=await db.read();const id=req.student.id;
    if(Object.values(data.activeExams[id]||{}).some(p=>p.mode==="mock"&&p.deadline<=Date.now())){
      await db.transact(d=>{const now=Date.now();for(const p of Object.values(d.activeExams[id]||{}))if(p.mode==="mock"&&p.deadline<=now)finishMock(d,id,p,now);});
      data=await db.read();
    }
    res.json({history:Object.values(data.quizHistory[id]||{}),bookmarks:Object.values(data.bookmarks[id]||{}),activeExams:Object.values(data.activeExams[id]||{}).map(({answerKey,...p})=>p),wrongQuestions:Object.values(data.wrongQuestions[id]||{})});
  });
  router.get("/revision",async(req,res)=>{
    const data=await db.read(),now=Date.now();
    const records=Object.values(data.revision[req.student.id]||{});
    const items=records.map(r=>({...r,status:r.completed?"completed":r.dueAt<=now?"due":"upcoming"})).sort((a,b)=>(a.dueAt??Infinity)-(b.dueAt??Infinity));
    const day=t=>Math.floor((t+19800000)/86400000);
    const questions=lookupQuestions&&items.length?await lookupQuestions(items.map(r=>r.questionId)):items.map(()=>null);
    const enriched=items.map((r,i)=>({...r,calendarStatus:r.status==="due"?(day(r.dueAt)<day(now)?"overdue":"today"):r.status,question:questions[i]?{question:questions[i].question,subject:questions[i].subject||questions[i].section,topic:questions[i].topic}:null}));
    res.json({items:enriched,counts:{due:items.filter(r=>r.status==="due").length,today:enriched.filter(r=>r.calendarStatus==="today").length,overdue:enriched.filter(r=>r.calendarStatus==="overdue").length,upcoming:items.filter(r=>r.status==="upcoming").length,completed:items.filter(r=>r.completed).length}});
  });
  router.post("/revision-start",async(req,res)=>{
    const ids=req.body?.questionIds;
    if(!Array.isArray(ids)||ids.length<1||ids.length>500||new Set(ids).size!==ids.length||!ids.every(validQuestionId))return fail(res,400,"Select 1–500 unique questions.");
    const data=await db.read(),now=Date.now(),records=data.revision[req.student.id]||{};
    if(!ids.every(id=>records[id]&&!records[id].completed&&records[id].dueAt<=now))return fail(res,409,"Select only due revision questions.");
    if(!lookupQuestions)return fail(res,503,"Question bank unavailable.");
    const {questions,fileImageMap}=await lookupQuestions(ids,true);
    if(!questions.every(q=>q&&Array.isArray(q.options)&&q.options.length>=2))return fail(res,409,"Some original questions are unavailable.");
    res.json({questions,fileImageMap});
  });
  router.get("/wrong-questions",async(req,res)=>{
    const data=await db.read();
    const records=Object.values(data.wrongQuestions[req.student.id]||{}).sort((a,b)=>b.lastWrongAt-a.lastWrongAt);
    const offset=Math.max(0,Number.parseInt(req.query.offset,10)||0);
    const limit=Math.min(100,Math.max(1,Number.parseInt(req.query.limit,10)||50));
    const page=records.slice(offset,offset+limit);
    const questions=lookupQuestions&&page.length?await lookupQuestions(page.map(r=>r.questionId)):page.map(()=>null);
    res.json({total:records.length,items:page.map((record,i)=>({...record,question:questions[i]||null}))});
  });
  router.get("/bookmarks",async(req,res)=>{
    const data=await db.read();
    const records=Object.values(data.bookmarks[req.student.id]||{}).sort((a,b)=>b.savedAt-a.savedAt);
    const offset=Math.max(0,Number.parseInt(req.query.offset,10)||0);
    const limit=Math.min(100,Math.max(1,Number.parseInt(req.query.limit,10)||50));
    const page=records.slice(offset,offset+limit);
    const questions=lookupQuestions&&page.length?await lookupQuestions(page.map(r=>r.questionId)):page.map(()=>null);
    res.json({total:records.length,items:page.map((r,i)=>({...r,question:questions[i]||null}))});
  });
  router.post("/saved-practice",async(req,res)=>{
    const {source,questionIds}=req.body||{};
    if(!["bookmarks","wrongQuestions"].includes(source)||!Array.isArray(questionIds)||questionIds.length<1||questionIds.length>500||new Set(questionIds).size!==questionIds.length||!questionIds.every(validQuestionId))return fail(res,400,"Invalid saved question selection.");
    const data=await db.read(),records=data[source][req.student.id]||{};
    if(!questionIds.every(id=>Object.hasOwn(records,id)))return fail(res,404,"Some selected questions are not in your saved list.");
    if(!lookupQuestions)return fail(res,503,"Question bank unavailable.");
    const {questions,fileImageMap}=await lookupQuestions(questionIds,true);
    if(!Array.isArray(questions)||questions.length!==questionIds.length||!questions.every((q,i)=>q&&q.questionId===questionIds[i]&&Array.isArray(q.options)&&q.options.length>=2&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length))return fail(res,409,"Original questions unavailable or changed.");
    res.json({questions,fileImageMap:fileImageMap||{}});
  });
  router.post("/bookmarks",async(req,res)=>{
    const {questionId,saved}=req.body||{};
    if(!validQuestionId(questionId)||typeof saved!=="boolean") return fail(res,400,"Invalid bookmark.");
    await db.transact(data=>{
      const records=data.bookmarks[req.student.id]??={};
      if(saved) records[questionId]={questionId,savedAt:Date.now()};
      else delete records[questionId];
    });
    res.sendStatus(204);
  });
  const summarizeQuestions=(questions,answers,key)=>{
    const topics=new Map(),difficulty=new Map();
    questions.forEach((q,i)=>{
      const subject=String(q.subject||q.section||"Uncategorized"),topic=String(q.topic||"General");
      const level=[0,1,2].includes(q.level)?["Easy","Medium","Hard"][q.level]:"Unknown";
      const outcome=answers[i]===null?"skipped":answers[i]===key[i]?"correct":"wrong";
      const k=JSON.stringify([subject,topic]),row=topics.get(k)||{subject,topic,total:0,correct:0,wrong:0,skipped:0};
      row.total++;row[outcome]++;topics.set(k,row);
      const d=difficulty.get(level)||{level,total:0,correct:0,wrong:0,skipped:0};d.total++;d[outcome]++;difficulty.set(level,d);
    });
    return {breakdown:[...topics.values()],difficulty:[...difficulty.values()]};
  };
  const finishMock=(data,id,p,now)=>{
    const correct=p.answers.filter((a,i)=>a!==null&&a===p.answerKey[i]).length,answered=p.answers.filter(a=>a!==null).length,wrong=answered-correct,total=p.questionIds.length;
    const marks=Number((correct*p.mock.marks-wrong*p.mock.penalty).toFixed(2)),maxMarks=Number((total*p.mock.marks).toFixed(2));
    const record={attemptId:p.attemptId,mode:"mock",questionIds:p.questionIds,optionOrders:p.optionOrders,answers:p.answers,canonicalAnswers:p.answers.map((a,i)=>a===null?null:p.optionOrders[i][a]),total,answered,correct,wrong,skipped:total-answered,marks,maxMarks,accuracy:answered?Math.round(correct/answered*10000)/100:0,scorePercent:Math.round(marks/maxMarks*10000)/100,scoreVerified:true,mock:p.mock,startedAt:p.startedAt,completedAt:Math.min(now,p.deadline),durationSeconds:Math.max(0,Math.round((Math.min(now,p.deadline)-p.startedAt)/1000))};
    if(Array.isArray(p.questionMeta)&&p.questionMeta.length===p.answers.length)Object.assign(record,summarizeQuestions(p.questionMeta,p.answers,p.answerKey));
    (data.quizHistory[id]??={})[p.attemptId]=record;delete data.activeExams[id][p.attemptId];return record;
  };
  const publicMock=p=>{const {answerKey,...rest}=p;return rest;};
  router.post("/mock-start",async(req,res)=>{
    const {questionIds,optionOrders,duration,marks,penalty,pattern,review,sections}=req.body||{};
    if(!Array.isArray(questionIds)||!questionIds.length||questionIds.length>500||new Set(questionIds).size!==questionIds.length||!questionIds.every(validQuestionId)||!Array.isArray(optionOrders)||optionOrders.length!==questionIds.length||!Number.isInteger(duration)||duration<1||duration>300||!Number.isFinite(marks)||marks<=0||marks*questionIds.length<.5-1e-9||marks*questionIds.length>2000+1e-9||!Number.isFinite(penalty)||penalty<0||penalty>10||typeof pattern!=="string"||pattern.length>100||typeof review!=="boolean")return fail(res,400,"Invalid mock configuration.");
    if(!lookupQuestions)return fail(res,503,"Question bank unavailable.");
    const questions=await lookupQuestions(questionIds);
    if(!questions.every((q,i)=>q&&Array.isArray(q.options)&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length&&Array.isArray(optionOrders[i])&&optionOrders[i].length===q.options.length&&new Set(optionOrders[i]).size===q.options.length&&optionOrders[i].every(n=>Number.isInteger(n)&&n>=0&&n<q.options.length)))return fail(res,409,"Question bank changed.");
    let windows=null;
    if(sections!==undefined&&sections!==null){
      if(!Array.isArray(sections)||!sections.length||sections.length>questionIds.length||!sections.every(s=>s&&Number.isInteger(s.count)&&s.count>0&&Number.isInteger(s.minutes)&&s.minutes>0)||sections.reduce((n,s)=>n+s.count,0)!==questionIds.length||sections.reduce((n,s)=>n+s.minutes,0)!==duration)return fail(res,400,"Invalid section allocation.");
      let index=0,minute=0;
      windows=sections.map(s=>{const w={start:index,end:index+s.count,from:minute,to:minute+s.minutes};index=w.end;minute=w.to;return w;});
    }
    const progress=await db.transact(data=>{
      const id=req.student.id,records=data.activeExams[id]??={},now=Date.now();
      for(const p of Object.values(records))if(p.mode==="mock"&&p.deadline<=now)finishMock(data,id,p,now);
      if(Object.keys(records).length>=50)return null;
      const attemptId=randomUUID(),mock={pattern,duration,marks,penalty,review,windows};
      return records[attemptId]={attemptId,mode:"mock",questionIds,optionOrders,questionMeta:questions.map(q=>({subject:q.subject||q.section,topic:q.topic,level:q.level})),answerKey:questions.map((q,i)=>optionOrders[i].indexOf(q.answer)),answers:questionIds.map(()=>null),reviewFlags:questionIds.map(()=>false),currentIndex:0,version:0,startedAt:now,deadline:now+duration*60000,updatedAt:now,mock};
    });
    if(!progress)return fail(res,409,"Attempt limit reached.");
    res.json({progress:publicMock(progress),serverNow:Date.now()});
  });
  router.get("/mock-resume/:attemptId",async(req,res)=>{
    const attemptId=req.params.attemptId,id=req.student.id;
    if(!validId(attemptId))return fail(res,400,"Invalid attempt.");
    const readAttempt=async()=>{
      const data=await db.read(),record=data.quizHistory[id]?.[attemptId],p=data.activeExams[id]?.[attemptId];
      if(record?.mode==="mock")return {record};
      if(p?.mode!=="mock")return null;
      if(p.deadline<=Date.now())return db.transact(d=>{
        const old=d.quizHistory[id]?.[attemptId],current=d.activeExams[id]?.[attemptId];
        if(old?.mode==="mock")return {record:old};
        if(current?.mode!=="mock")return null;
        return {record:finishMock(d,id,current,Date.now())};
      });
      return {progress:p};
    };
    const initial=await readAttempt();
    if(!initial)return fail(res,404,"Mock attempt not found.");
    if(initial.record)return res.json({...initial,serverNow:Date.now()});
    if(!lookupQuestions)return fail(res,503,"Question bank unavailable.");
    const {questions,fileImageMap}=await lookupQuestions(initial.progress.questionIds,true);
    const latest=await readAttempt();
    if(!latest)return fail(res,404,"Mock attempt not found.");
    if(latest.record)return res.json({...latest,serverNow:Date.now()});
    const p=latest.progress,now=Date.now();
    if(!questions.every((q,i)=>q&&Array.isArray(q.options)&&q.options.length===p.optionOrders[i].length&&p.optionOrders[i].indexOf(q.answer)===p.answerKey[i]))return fail(res,409,"Original questions unavailable or changed.");
    const snapshot=questions.map((q,i)=>({...q,questionId:p.questionIds[i],originalOptionIndices:p.optionOrders[i],options:p.optionOrders[i].map(j=>q.options[j]),answer:p.answerKey[i]}));
    const elapsed=(now-p.startedAt)/60000,w=p.mock.windows?.find(w=>elapsed>=w.from&&elapsed<w.to);
    const currentIndex=w&&(p.currentIndex<w.start||p.currentIndex>=w.end)?w.start:p.currentIndex;
    res.json({progress:{...publicMock(p),currentIndex},questions:snapshot,fileImageMap,serverNow:now});
  });
  router.post("/mock-progress",async(req,res)=>{
    const {attemptId,version,answers,currentIndex,reviewFlags,submit}=req.body||{};
    if(!validId(attemptId)||!Number.isSafeInteger(version)||version<0||!Array.isArray(answers)||!Array.isArray(reviewFlags)||!Number.isInteger(currentIndex)||typeof submit!=="boolean")return fail(res,400,"Invalid mock progress.");
    const result=await db.transact(data=>{
      const id=req.student.id,now=Date.now(),existing=data.quizHistory[id]?.[attemptId];
      if(existing?.mode==="mock")return {record:existing};
      const p=data.activeExams[id]?.[attemptId];
      if(!p||p.mode!=="mock")return null;
      if(now>=p.deadline)return {record:finishMock(data,id,p,now)};
      if(p.version!==version||answers.length!==p.questionIds.length||reviewFlags.length!==answers.length||currentIndex<0||currentIndex>=answers.length||!reviewFlags.every(v=>typeof v==="boolean")||!answers.every((a,i)=>a===null||(Number.isInteger(a)&&a>=0&&a<p.optionOrders[i].length)))return null;
      const elapsed=(now-p.startedAt)/60000;
      const allowed=i=>!p.mock.windows||p.mock.windows.some(w=>elapsed>=w.from&&elapsed<w.to&&i>=w.start&&i<w.end);
      p.answers=p.answers.map((a,i)=>allowed(i)?answers[i]:a);
      p.reviewFlags=p.reviewFlags.map((a,i)=>allowed(i)&&p.mock.review?reviewFlags[i]:a);
      p.currentIndex=allowed(currentIndex)?currentIndex:(p.mock.windows?.find(w=>elapsed>=w.from&&elapsed<w.to)?.start??p.currentIndex);
      p.version++;p.updatedAt=now;
      return submit?{record:finishMock(data,id,p,now)}:{progress:publicMock(p)};
    });
    if(!result)return fail(res,409,"Mock conflict or invalid progress.");
    res.json({...result,serverNow:Date.now()});
  });
  router.post("/practice-progress",async(req,res)=>{
    const {attemptId,questionIds,answers,currentIndex,version,optionOrders,reviewFlags,fiftyFiftyFlags,hiddenOptions}=req.body||{};
    if(!validId(attemptId)||!Array.isArray(questionIds)||questionIds.length<1||questionIds.length>500||!questionIds.every(validQuestionId)||new Set(questionIds).size!==questionIds.length||!Array.isArray(answers)||answers.length!==questionIds.length||!answers.every(a=>a===null||(Number.isInteger(a)&&a>=0&&a<20))||!Number.isInteger(currentIndex)||currentIndex<0||currentIndex>=questionIds.length||!Number.isSafeInteger(version)||version<0) return fail(res,400,"Invalid practice progress.");
    if(hiddenOptions!==undefined&&(!Array.isArray(hiddenOptions)||hiddenOptions.length!==questionIds.length||!Array.isArray(optionOrders)||optionOrders.length!==questionIds.length||!hiddenOptions.every((v,i)=>v===null||(Array.isArray(v)&&Array.isArray(optionOrders[i])&&v.length>0&&v.length<optionOrders[i].length&&new Set(v).size===v.length&&v.every(n=>Number.isInteger(n)&&n>=0&&n<optionOrders[i].length)))))return fail(res,400,"Invalid hidden options.");
    if([reviewFlags,fiftyFiftyFlags].some(flags=>flags!==undefined&&(!Array.isArray(flags)||flags.length!==questionIds.length||!flags.every(v=>typeof v==="boolean"))))return fail(res,400,"Invalid practice flags.");
    if(optionOrders!==undefined && (!Array.isArray(optionOrders)||optionOrders.length!==questionIds.length||!optionOrders.every((order,i)=>Array.isArray(order)&&order.length>=2&&order.length<=20&&new Set(order).size===order.length&&order.every(n=>Number.isInteger(n)&&n>=0&&n<order.length)&&(answers[i]===null||answers[i]<order.length))))return fail(res,400,"Invalid option order.");
    const result=await db.transact(data=>{
      const id=req.student.id, records=data.activeExams[id]??={};
      if(data.quizHistory[id]?.[attemptId]) return null;
      const previous=records[attemptId];
      if(previous?.mode==="mock")return null;
      if((previous?.version??0)!==version || (previous&&JSON.stringify(previous.questionIds)!==JSON.stringify(questionIds))) return null;
      if(previous&&JSON.stringify(previous.optionOrders??null)!==JSON.stringify(optionOrders??null))return null;
      if(!previous&&Object.keys(records).length>=50) return null;
      return records[attemptId]={attemptId,questionIds,answers,optionOrders:optionOrders??null,canonicalAnswers:optionOrders?answers.map((a,i)=>a===null?null:optionOrders[i][a]):null,reviewFlags:reviewFlags??previous?.reviewFlags??null,fiftyFiftyFlags:fiftyFiftyFlags??previous?.fiftyFiftyFlags??null,hiddenOptions:hiddenOptions??previous?.hiddenOptions??null,currentIndex,version:version+1,updatedAt:Date.now(),mode:"practice"};
    });
    if(!result) return fail(res,409,"Progress conflict or limit reached.");
    res.json({progress:result});
  });
  router.post("/complete-practice",async(req,res)=>{
    const {attemptId,version}=req.body||{};
    if(!validId(attemptId)||!Number.isSafeInteger(version)||version<1) return fail(res,400,"Invalid attempt.");
    const result=await db.transact(async data=>{
      const id=req.student.id, history=data.quizHistory[id]??={};
      if(history[attemptId]) return history[attemptId];
      const progress=data.activeExams[id]?.[attemptId];
      if(!progress||progress.mode==="mock"||progress.version!==version) return null;
      const record={attemptId,mode:"practice",questionIds:progress.questionIds,answers:progress.answers,optionOrders:progress.optionOrders??null,canonicalAnswers:progress.canonicalAnswers??null,total:progress.questionIds.length,answered:progress.answers.filter(a=>a!==null).length,completedAt:Date.now(),scoreVerified:false};
      if(lookupQuestions && progress.optionOrders && progress.canonicalAnswers){
        const questions=await lookupQuestions(progress.questionIds);
        if(questions.every((q,i)=>q&&q.options.length===progress.optionOrders[i].length&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length)){
          let correct=0,wrong=0,skipped=0;
          const breakdown=new Map();
          questions.forEach((q,i)=>{
            const a=progress.canonicalAnswers[i];
            const questionId=progress.questionIds[i];
            const subject=String(q.subject||q.section||"Uncategorized"),topic=String(q.topic||"General");
            const key=JSON.stringify([subject,topic]);
            const stats=breakdown.get(key)||{subject,topic,total:0,correct:0,wrong:0,skipped:0};
            stats.total++;stats[a===null?"skipped":a===q.answer?"correct":"wrong"]++;breakdown.set(key,stats);
            const bank=data.wrongQuestions[id]??={};
            const previous=bank[questionId];
            const revisions=data.revision[id]??={};
            const revision=revisions[questionId];
            const intervals=[1,3,7,15], day=86400000;
            if(a!==null&&a!==q.answer){
              revisions[questionId]={questionId,stage:0,dueAt:record.completedAt+day,completed:false,updatedAt:record.completedAt};
            }else if(a===q.answer&&revision&&!revision.completed&&record.completedAt>=revision.dueAt){
              const stage=revision.stage+1;
              revisions[questionId]={...revision,stage,completed:stage>=intervals.length,dueAt:stage>=intervals.length?null:record.completedAt+intervals[stage]*day,updatedAt:record.completedAt};
            }
            if(a===null)skipped++;
            else if(a===q.answer){
              correct++;
              if(previous)bank[questionId]={...previous,correctCount:(previous.correctCount||0)+1,consecutiveCorrect:(previous.consecutiveCorrect||0)+1,lastPracticedAt:record.completedAt,mastered:revisions[questionId]?.completed===true};
            }else{
              wrong++;
              bank[questionId]={...previous,questionId,wrongCount:(previous?.wrongCount||0)+1,correctCount:previous?.correctCount||0,consecutiveCorrect:0,lastWrongAnswer:a,lastWrongAt:record.completedAt,lastPracticedAt:record.completedAt,mastered:false};
            }
          });
          Object.assign(record,{...summarizeQuestions(questions,progress.canonicalAnswers,questions.map(q=>q.answer)),correct,wrong,skipped,accuracy:correct+wrong?Math.round(correct/(correct+wrong)*10000)/100:0,scorePercent:Math.round(correct/questions.length*10000)/100,scoreVerified:true});
        }
      }
      history[attemptId]=record;
      delete data.activeExams[id][attemptId];
      return record;
    });
    if(!result)return fail(res,409,"Save latest progress before submitting.");
    res.json({record:result});
  });
  router.post("/weak-topic-practice",async(req,res)=>{
    const {topics,mode,days}=req.body||{};
    if(!Array.isArray(topics)||topics.length<1||topics.length>20||!topics.every(t=>t&&typeof t.subject==="string"&&typeof t.topic==="string"&&t.subject.length<=300&&t.topic.length<=300)||!["all","practice","mock"].includes(mode)||![0,7,30].includes(days))return fail(res,400,"Invalid topic selection.");
    if(!lookupQuestions)return fail(res,503,"Question bank unavailable.");
    const data=await db.read(),cutoff=days?Date.now()-days*86400000:0;
    const history=Object.values(data.quizHistory[req.student.id]||{}).filter(r=>r.scoreVerified&&r.completedAt>=cutoff&&(mode==="all"||r.mode===mode)).sort((a,b)=>b.completedAt-a.completedAt);
    const ids=[...new Set(history.flatMap(r=>r.questionIds||[]))].slice(0,3000);
    const questions=await lookupQuestions(ids);
    const wanted=new Set(topics.map(t=>JSON.stringify([t.subject,t.topic])));
    const matched=questions.filter(q=>q&&wanted.has(JSON.stringify([String(q.subject||q.section||"Uncategorized"),String(q.topic||"General")]))).slice(0,100);
    if(!matched.length)return fail(res,404,"No available questions for selected topics.");
    const recovered=await lookupQuestions(matched.map(q=>q.questionId),true);
    if(!recovered.questions.every(q=>q&&Array.isArray(q.options)&&q.options.length>=2))return fail(res,409,"Question bank changed. Try again.");
    res.json(recovered);
  });
  router.get("/history/:attemptId",async(req,res)=>{
    const attemptId=req.params.attemptId;
    if(!validId(attemptId))return fail(res,400,"Invalid attempt.");
    const data=await db.read(),record=data.quizHistory[req.student.id]?.[attemptId];
    if(!record)return fail(res,404,"Quiz history not found.");
    if(!lookupQuestions||!record.optionOrders)return fail(res,409,"Original option order unavailable.");
    const {questions,fileImageMap}=await lookupQuestions(record.questionIds,true);
    if(!questions.every((q,i)=>q&&Array.isArray(q.options)&&q.options.length===record.optionOrders[i].length))return fail(res,409,"Original questions unavailable or changed.");
    const snapshot=questions.map((q,i)=>({...q,questionId:record.questionIds[i],originalOptionIndices:record.optionOrders[i],options:record.optionOrders[i].map(j=>q.options[j]),answer:record.optionOrders[i].indexOf(q.answer)}));
    res.json({record,questions:snapshot,fileImageMap});
  });
  router.get("/practice-resume/:attemptId",async(req,res)=>{
    const attemptId=req.params.attemptId;
    if(!validId(attemptId))return fail(res,400,"Invalid attempt.");
    const data=await db.read();
    const progress=data.activeExams[req.student.id]?.[attemptId];
    if(!progress||progress.mode==="mock")return fail(res,404,"Practice attempt not found.");
    if(!lookupQuestions||!progress.optionOrders)return fail(res,409,"Original option order unavailable.");
    const {questions,fileImageMap}=await lookupQuestions(progress.questionIds,true);
    if(!questions.every((q,i)=>q&&Array.isArray(q.options)&&q.options.length===progress.optionOrders[i].length))return fail(res,409,"Original questions unavailable or changed.");
    const snapshot=questions.map((q,i)=>{
      const order=progress.optionOrders[i];
      return {...q,questionId:progress.questionIds[i],originalOptionIndices:order,options:order.map(index=>q.options[index]),answer:order.indexOf(q.answer)};
    });
    res.json({progress,questions:snapshot,fileImageMap});
  });
  router.post("/discard-practice",async(req,res)=>{
    const id=req.body?.attemptId;
    if(!validId(id)) return fail(res,400,"Invalid attempt.");
    await db.transact(data=>{if(data.activeExams[req.student.id]) delete data.activeExams[req.student.id][id];});
    res.sendStatus(204);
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
