import fs from "node:fs";

const repairs = [
  {
    file: "ai-tutor-phase4.js",
    before: "document.body.appendChild(modal);});}}",
    after: "document.body.appendChild(modal);}}); }",
    reason: "Close the image-preview callback and listener in the correct order."
  },
  {
    file: "api/_generate.js",
    before: "'8. Skip tables of contents, references, acknowledgements and blank or unreadable parts.'\n  '9.",
    after: "'8. Skip tables of contents, references, acknowledgements and blank or unreadable parts.',\n  '9.",
    reason: "Restore the missing comma between adjacent prompt strings."
  },
  {
    file: "nav.js",
    before: "https?:\\\\/\\\\/",
    after: "https?:\\/",
    reason: "Correct escaped slash syntax in the navigation URL regular expression."
  },
  {
    file: "gpa-cgpa-planner.html",
    before: "?'You've used all 3 free GPA and CGPA Planner trials for today. Your allowance resets tomorrow.':'Your GPA & CGPA Planner access could not be verified. Please try again.'",
    after: '?"You\'ve used all 3 free GPA and CGPA Planner trials for today. Your allowance resets tomorrow.":\'Your GPA & CGPA Planner access could not be verified. Please try again.\'',
    reason: "Use a double-quoted message so the apostrophe does not terminate the JavaScript string."
  }
];

const changed = [];
for (const repair of repairs) {
  const source = fs.readFileSync(repair.file, "utf8");
  const occurrences = source.split(repair.before).length - 1;
  if (occurrences === 0) continue;
  if (occurrences !== 1) {
    throw new Error(`Refusing ${repair.file}: expected one exact safe-repair target, found ${occurrences}`);
  }
  fs.writeFileSync(repair.file, source.replace(repair.before, repair.after));
  changed.push({ file: repair.file, reason: repair.reason });
}
fs.writeFileSync("guardian-safe-repair-report.md",
  "# LIVE GUARDIAN safe-repair report\\n\\n" +
  (changed.length ? changed.map(x => `- ${x.file}: ${x.reason}`).join("\\n") : "No allowlisted syntax defects were present.") +
  "\\n");
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `has_repairs=${changed.length ? "true" : "false"}\\n`);
}
for (const item of changed) console.log(`REPAIRED ${item.file}: ${item.reason}`);
console.log(`SAFE_REPAIRS_APPLIED=${changed.length}`);
