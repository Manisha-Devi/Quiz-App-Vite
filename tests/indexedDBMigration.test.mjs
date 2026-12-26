import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
test("migration does not delete stores",async()=>{
 const source=await fs.readFile(new URL("../src/utils/indexedDB.jsx",import.meta.url),"utf8");
 assert.match(source,/indexedDB\.open\("quizDatabase", 4\)/);
 assert.doesNotMatch(source,/deleteObjectStore/);
 for(const name of ["jsonFiles","jsonImages","examData","userSettings","examResults"]) assert.ok(source.includes(name));
});
