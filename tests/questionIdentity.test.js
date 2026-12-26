import test from "node:test";
import assert from "node:assert/strict";
import { assignQuestionIds } from "../server/questionBank.js";
const a={question:"A",options:["x","y"],answer:0,level:0};
const b={question:"B",options:["x","y"],answer:1,level:1};
test("stable IDs across reorder",()=>{
 const first=assignQuestionIds([a,b],"bank");
 const second=assignQuestionIds([b,a],"bank",first);
 assert.equal(first[0].questionId,second[1].questionId);
 assert.equal(first[1].questionId,second[0].questionId);
});
test("duplicates and separate banks",()=>{
 const first=assignQuestionIds([a,a],"bank");
 assert.notEqual(first[0].questionId,first[1].questionId);
 assert.notEqual(first[0].questionId,assignQuestionIds([a],"other")[0].questionId);
});
test("preserves question fields",()=>{
 const {questionId,...rest}=assignQuestionIds([a],"bank")[0];
 assert.ok(questionId);
 assert.deepEqual(rest,a);
});
