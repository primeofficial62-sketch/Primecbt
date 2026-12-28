import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
test("Home Quick Actions exposes AI Learning Studio without duplicating the floating AI Tutor",async()=>{
 const home=await read("../home.html"),start=home.indexOf('<div class="quick-actions">'),end=home.indexOf("</div>",start),quick=home.slice(start,end);
 assert.match(quick,/id="aiLearningToolsQuickAction"/);assert.match(quick,/href="ai-learning-tools\.html"/);assert.match(quick,/<span>AI Learning Studio<\/span>/);assert.match(home,/class="prime-ai-fab"/);assert.doesNotMatch(quick,/AI Tutor/);
});
test("PRIME AI Learning Studio exposes its searchable tool directory and existing learning workspaces",async()=>{
 const page=await read("../ai-learning-tools.html");
 assert.match(page,/<title>PRIME AI Learning Studio \| PRIME-CBT<\/title>/);
 assert.match(page,/aria-label="Explore your AI tools"/);
 for(const mode of ["quiz","mastery_test","exam_insights","audio_explainer","video_recommendations","mind_map"]){assert.match(page,new RegExp('data-studio-mode="'+mode+'"'))}
 for(const id of ["learningProfilePanel","courseMaterialTools","weaknessDetectorPanel","multiAgentPanel","documentComparePanel","primeIntelligenceWorkspace","voiceVerificationPanel","quickRevisionFormulaPanel"]){assert.match(page,new RegExp('id="'+id+'"'))}
 assert.match(page,/data-studio-filter="practice"/);
 assert.match(page,/data-studio-filter="understand"/);
 assert.match(page,/data-studio-filter="progress"/);
 assert.match(page,/studioToolSearch/);
 assert.match(page,/--bg:#070D1C/);assert.match(page,/--green:#31D3A2/);
 assert.match(page,/#voiceVerificationPanel\{display:none!important\}/);
});

test("AI access notice never destroys the underlying page DOM",async()=>{
 const gate=await read("../prime-ai-access.js");
 assert.doesNotMatch(gate,/document\.body\.innerHTML\s*=\s*["']["']/);
 assert.match(gate,/id\s*=\s*["']primeAiAccessNotice["']/);
 assert.match(gate,/overlay\.appendChild\(card\)/);
});
