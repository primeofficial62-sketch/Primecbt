import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
test("Home Quick Actions exposes AI Learning Tools without duplicating the floating AI Tutor",async()=>{
 const home=await read("../home.html"),start=home.indexOf('<div class="quick-actions">'),end=home.indexOf("</div>",start),quick=home.slice(start,end);
 assert.match(quick,/id="aiLearningToolsQuickAction"/);assert.match(quick,/href="ai-learning-tools\.html"/);assert.match(home,/class="prime-ai-fab"/);assert.doesNotMatch(quick,/AI Tutor/);
});
test("AI Learning Tools has a visible directory to its major tool groups",async()=>{
 const page=await read("../ai-learning-tools.html");
 for(const id of ["learningProfilePanel","courseMaterialTools","weaknessDetectorPanel","multiAgentPanel","documentComparePanel","primeIntelligenceWorkspace","voiceVerificationPanel"]){assert.match(page,new RegExp('href="#'+id+'"'));assert.match(page,new RegExp('id="'+id+'"'))}
 assert.match(page,/--bg:#070D1C/);assert.match(page,/--green:#31D3A2/);
});

test("AI access notice never destroys the underlying page DOM",async()=>{
 const gate=await read("../prime-ai-access.js");
 assert.doesNotMatch(gate,/document\.body\.innerHTML\s*=\s*["']["']/);
 assert.match(gate,/id\s*=\s*["']primeAiAccessNotice["']/);
 assert.match(gate,/overlay\.appendChild\(card\)/);
});
