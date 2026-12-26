import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser=await chromium.launch({headless:true});
const now=Date.now(),qid="visual-test-q1";
const question={questionId:qid,question:"Which number is even?",options:["1","2","3","5"],answer:1,subject:"Mathematics",section:"Math",topic:"Numbers",level:0,explanation:"2 is divisible by 2."};
const result={attemptId:"visual-attempt",mode:"practice",completedAt:now,total:10,answered:9,correct:6,wrong:3,skipped:1,accuracy:66.67,scorePercent:60,scoreVerified:true,breakdown:[{subject:"Mathematics",topic:"Numbers",total:10,correct:6,wrong:3,skipped:1}],difficulty:[{level:"Easy",total:10,correct:6,wrong:3,skipped:1}]};
const mock={attemptId:"visual-mock",mode:"mock",questionIds:[qid],answers:[null],reviewFlags:[false],updatedAt:now,deadline:now+1200000};
const user={id:"visual-user",name:"Sample Student",email:"student@example.test",verified:true};
const settings=dark=>({practice:true,drawing:false,shuffle:true,retry:false,dark,bold:false});
const study={history:[result],activeExams:[mock],bookmarks:[],wrongQuestions:[]};
const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"authorization,content-type"};
await fs.mkdir("visual-smoke",{recursive:true});
try{
 for(const [device,width,height] of [["mobile",360,800],["desktop",1280,900]])for(const dark of [false,true]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:dark?"dark":"light"});
  const progressRequests=[];
  let savedPractice=null,completedPractice=null;
  await context.route("**/api/**",async route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
   if(path==="/api/auth/practice-progress"){const p=route.request().postDataJSON();progressRequests.push(p);return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({progress:{...p,version:p.version+1}})});}
   if(path==="/api/auth/practice-progress"){practiceSaves++;const body=route.request().postDataJSON();return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({progress:{...body,version:body.version+1}})});}
   if(path==="/api/auth/practice-progress"){
    const body=route.request().postDataJSON();
    savedPractice={...body,mode:"practice",version:body.version+1,updatedAt:Date.now()};
    return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({progress:savedPractice})});
   }
   if(path==="/api/auth/complete-practice"){
    const body=route.request().postDataJSON();
    assert.equal(body.attemptId,savedPractice.attemptId);
    assert.equal(body.version,savedPractice.version);
    completedPractice={...result,attemptId:body.attemptId,questionIds:savedPractice.questionIds,answers:savedPractice.answers,total:1,answered:1,completedAt:Date.now()};
    savedPractice=null;
    return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({record:completedPractice})});
   }
   const responses={
    "/api/auth/login":{token:"visual-smoke-token",user},"/api/question-bank/select":{questions:[question],fileImageMap:{}},
    "/api/auth/login":{user,token:"visual-smoke-token"},
    "/api/question-bank/select":{questions:[question],fileImageMap:{}},
    "/api/auth/login":{user,token:"visual-smoke-token"},"/api/auth/me":{user},"/api/auth/settings":{settings:settings(dark)},"/api/auth/devices":{devices:[]},
    "/api/auth/study":{...study,history:[...study.history,...(completedPractice?[completedPractice]:[])],activeExams:[...study.activeExams,...(savedPractice?[savedPractice]:[])]},"/api/auth/revision":{items:[{questionId:qid,stage:1,status:"due",calendarStatus:"today",dueAt:now-1000,question}],counts:{today:1,overdue:0,upcoming:0,completed:0}},
    "/api/auth/bookmarks":{total:1,items:[{questionId:qid,question,savedAt:now}]},
    "/api/auth/wrong-questions":{total:1,items:[{questionId:qid,question,wrongCount:2,mastered:false,lastWrongAnswer:0}]},
    "/api/question-bank/select":{questions:[question],fileImageMap:{}},"/api/question-bank":{files:[{filename:"Math",questionCount:50,levelCounts:{0:50,1:0,2:0},metadata:{title:"Mathematics",index:["Mathematics"],exams:["JKSSB JA"]}}]}
   };
   return route.fulfill({status:responses[path]?200:404,headers,contentType:"application/json",body:JSON.stringify(responses[path]||{error:"Not mocked"})});
  });
  const page=await context.newPage();
  const errors=[];page.on("pageerror",err=>errors.push(err.message));
  // Quick Practice must not reserve space or render account navigation.
  await page.goto("http://127.0.0.1:4173/login");

  await page.getByRole("link",{name:/Quick Practice/}).click();
  await page.locator(".vn-exam-panel").waitFor({state:"visible"});
  assert.equal(await page.getByRole("navigation",{name:"Student navigation"}).count(),0,"Guest Quick Practice must have no student bar");
  assert.equal(await page.locator(".vn-bottom-layout").count(),0,"Guest Quick Practice must have no bottom clearance");
  assert.equal(await page.locator(".vn-student-home").count(),0,"Guest must use original home");
  await page.screenshot({path:"visual-smoke/"+device+"-"+(dark?"dark":"light")+"-guest.png",fullPage:true});
  // Submit the actual login form instead of injecting a session to check routing.
  await page.goto("http://127.0.0.1:4173/login");
  await page.evaluate(()=>{localStorage.removeItem("vidyaneer.student.session");sessionStorage.removeItem("vidyaneer.student.session");});
  await page.getByLabel("Email",{exact:true}).fill("student@example.test");
  await page.locator("input[type=password]").fill("visual-test-password");
  await page.getByRole("button",{name:"Login",exact:true}).click();
  await page.waitForURL("http://127.0.0.1:4173/");
  await page.locator(".vn-student-home").waitFor({state:"visible"});
  await page.locator(".vn-home-subject summary").first().click();
  await page.locator(".vn-home-topic input").first().check();
  await page.getByRole("button",{name:"Continue to Quiz Setup"}).click();
  await page.waitForURL("**/sections?mode=student");
  await page.locator(".section-card").first().waitFor({state:"visible"});
  assert.ok(await page.locator(".config-practice input").isChecked(),"Student practice should default to enabled from account preferences");
  assert.equal(await page.getByRole("navigation",{name:"Student navigation"}).count(),0,"Quiz setup should not show hub bar");
  await page.locator(".difficulty-level-0 button[title=Increase]").first().click();
  await page.getByRole("button",{name:"Start Quiz",exact:true}).click();
  await page.waitForURL("**/exam");
  await page.getByLabel("Option B",{exact:true}).click();
  await page.locator("button.submit").click();
  await page.locator(".submit-modal-btn.confirm-btn").click();
  await page.waitForURL("**/result");
  assert.ok(completedPractice,"Logged-in practice must complete through cloud API");
  assert.deepEqual(completedPractice.answers,[1]);
  // Use the actual login form and ensure the new account home opens.
  await page.goto("http://127.0.0.1:4173/login");
  await page.getByLabel("Email",{exact:true}).fill(user.email);
  await page.locator('input[type="password"]').fill("visual-test-password");
  await page.getByRole("button",{name:"Login",exact:true}).click();
  await page.locator(".vn-student-home").waitFor({state:"visible"});
  await page.getByText("Welcome, Sample Student",{exact:true}).waitFor();
  assert.equal(await page.locator(".vn-exam-panel").count(),0,"Account home must not use the guest layout");
  await page.locator(".vn-home-subject summary").first().click();
  await page.locator(".vn-home-topic").first().click();
  await page.getByRole("button",{name:"Continue to Quiz Setup"}).click();
  await page.locator(".section-card").first().waitFor();
  assert.ok(page.url().includes("mode=student"));
  assert.ok(await page.locator(".config-practice input").isChecked(),"Account practice defaults on");
  await page.locator(".difficulty-level-0 button[title='Increase']").first().click();
  const sync=page.waitForRequest(req=>req.url().endsWith("/api/auth/practice-progress")&&req.method()==="POST");
  await page.getByRole("button",{name:"Start Quiz",exact:true}).click();
  await page.waitForURL("**/exam");
  await sync;
  assert.ok(progressRequests.length>0,"Account quiz must send progress to the study API");
  assert.equal(await page.locator(".vn-student-home").count(),0,"Guest must retain original Home");
  await page.locator(".vn-folder-button").first().click();
  await page.locator(".vn-topic-file input").first().check();
  await page.locator(".vn-continue-btn").click();
  await page.locator(".difficulty-level-0 input").first().waitFor({state:"visible"});
  assert.equal(await page.locator(".config-practice input").isChecked(),false,"Guest retains original defaults");
  assert.equal(await page.locator(".vn-account-setup-note").count(),0);
  await page.locator(".config-practice input").check({force:true});
  await page.locator(".difficulty-level-0 input").first().fill("1");
  await page.getByRole("button",{name:"Start Quiz",exact:true}).click();
  await page.waitForURL("**/exam");
  await page.getByText(question.question,{exact:true}).first().waitFor({state:"visible"});
  assert.equal(practiceSaves,0,"Guest practice must not save to student account");
  await page.goto("http://127.0.0.1:4173/login");
  await page.locator('input[type="email"]').fill("student@example.test");
  await page.locator('input[type="password"]').fill("test-password-123");
  await page.getByRole("button",{name:"Login",exact:true}).click();
  await page.waitForURL("**/dashboard");
  await page.getByRole("navigation",{name:"Student navigation"}).getByRole("link",{name:"Home",exact:true}).click();
  await page.locator(".vn-student-home").waitFor({state:"visible"});
  await page.locator(".vn-home-subject summary").first().click();
  await page.locator(".vn-home-topic input").first().check();
  await page.getByRole("button",{name:/Continue to Quiz Setup/}).click();
  await page.waitForURL("**/sections?mode=student");
  await page.locator(".difficulty-level-0 input").first().waitFor({state:"visible"});
  assert.equal(await page.locator(".config-practice input").isChecked(),true,"Account practice defaults on");
  await page.locator(".vn-account-setup-note").waitFor({state:"visible"});
  await page.locator(".difficulty-level-0 input").first().fill("1");
  await page.getByRole("button",{name:"Start Quiz",exact:true}).click();
  await page.waitForURL("**/exam");
  await page.getByText(question.question,{exact:true}).first().waitFor({state:"visible"});
  await page.waitForFunction(()=>document.body.innerText.includes("Saved"),{},{timeout:15000});
  assert.ok(practiceSaves>0,"Account practice must save to server");
  for(const [path,selector,expected] of [
   ["/",".vn-student-home","Start a New Practice Quiz"],["/dashboard",".sd-tools","Detailed Analysis"],["/login",".vn-benefits","Secure Account"],["/signup",".vn-panel","Create Account"],["/profile",".vn-profile-identity","Sample Student"],["/history",".sd-history-card","Practice Quiz"],["/wrong-questions",".vn-wrong-card","Which number"],["/bookmarks",".vn-wrong-card","Which number"],["/revision",".sr-card","Numbers"],["/mock-test",".vn-patterns","JKSSB JA"],["/analytics",".pa-answer","Correct"],["/resume",".vn-resume-card","Mock Test"]
  ]){
   await page.goto("http://127.0.0.1:4173"+path);
   await page.locator(selector).first().waitFor({state:"visible",timeout:15000});
   assert.ok((await page.locator(selector).first().innerText()).includes(expected),path+" missing "+expected);
   if(dark&&["/login","/signup"].includes(path))await page.getByRole("button",{name:"Toggle theme"}).click();
   if(path==="/mock-test"){await page.getByRole("button",{name:"Next"}).click();await page.locator(".vn-toggle-list").waitFor();await page.getByRole("button",{name:"Next"}).click();await page.locator(".vn-mock-section").waitFor();}
   const nav=page.getByRole("navigation",{name:"Student navigation"});
   if(!["/login","/signup"].includes(path)){
    assert.equal(await nav.count(),1,path+" must have exactly one bottom bar");
    assert.deepEqual(await nav.getByRole("link").allTextContents(),["Home","Dashboard","Revision","Profile"]);
    const tab=path==="/"?"/":path==="/revision"?"/revision":path==="/profile"?"/profile":"/dashboard";
    assert.equal(await nav.locator("[aria-current]").getAttribute("href"),tab);
    const checkBottom=()=>page.evaluate(()=>{const r=document.querySelector(".vn-global-bottom-nav").getBoundingClientRect();return Math.abs(r.bottom-window.innerHeight)<=1&&r.left>=-1&&r.right<=window.innerWidth+1;});
    assert.ok(await checkBottom(),path+" bar not anchored");
    await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.ok(await checkBottom(),path+" bar moved on scroll");
    assert.ok(await page.evaluate(()=>{const bar=document.querySelector(".vn-global-bottom-nav").getBoundingClientRect();const main=document.querySelector(".App > main");return !main||main.getBoundingClientRect().bottom<=bar.top+1;}),path+" last content overlaps bar");
    await page.evaluate(()=>window.scrollTo(0,0));
   }else assert.equal(await nav.count(),0,"Auth pages should not show hub navigation");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),path+" horizontal overflow at "+device);
   await page.screenshot({path:"visual-smoke/"+device+"-"+(dark?"dark":"light")+"-"+path.slice(1)+".png",fullPage:true});
  }
  assert.deepEqual(errors,[],device+" page errors");
  await context.close();
 }
}finally{await browser.close();}
