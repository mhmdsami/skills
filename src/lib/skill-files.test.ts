import assert from "node:assert/strict";
import test from "node:test";
import { skillFileLimits, validateSkillFiles, validFilePath } from "./skill-files.ts";

test("validFilePath accepts nested relative paths and rejects unsafe ones", () => {
  assert.equal(validFilePath("scripts/groups.mjs"), true);
  assert.equal(validFilePath("agents/openai.yaml"), true);
  assert.equal(validFilePath(".gitignore"), true);
  assert.equal(validFilePath("SKILL.md"), false);
  assert.equal(validFilePath("skill.md"), false);
  assert.equal(validFilePath("/etc/passwd"), false);
  assert.equal(validFilePath("../secret"), false);
  assert.equal(validFilePath("scripts/../../x"), false);
  assert.equal(validFilePath("scripts//run.sh"), false);
  assert.equal(validFilePath("scripts\\run.ps1"), false);
  assert.equal(validFilePath("bad name.js"), false);
  assert.equal(validFilePath(""), false);
  assert.equal(validFilePath(`${"a".repeat(101)}.js`), false);
});

test("validateSkillFiles accepts text files and rejects invalid input", () => {
  const ok = validateSkillFiles([{ path: "scripts/run.mjs", content: "console.log(1)\n" }]);
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.files, [{ path: "scripts/run.mjs", content: "console.log(1)\n" }]);

  assert.match(validateSkillFiles("nope").error ?? "", /list/);
  assert.match(validateSkillFiles([{ path: "SKILL.md", content: "x" }]).error ?? "", /Invalid file path/);
  assert.match(validateSkillFiles([{ path: "a.txt", content: 1 }]).error ?? "", /text content/);
  assert.match(validateSkillFiles([{ path: "a.txt", content: "a\0b" }]).error ?? "", /text file/);
  assert.match(validateSkillFiles([{ path: "a.txt", content: "x" }, { path: "A.TXT", content: "y" }]).error ?? "", /listed twice/);
  assert.match(validateSkillFiles(Array.from({ length: skillFileLimits.maxFiles + 1 }, (_, index) => ({ path: `f${index}.txt`, content: "x" }))).error ?? "", /at most/);
  assert.match(validateSkillFiles([{ path: "big.txt", content: "x".repeat(skillFileLimits.maxFileBytes + 1) }]).error ?? "", /over/);
  const big = "x".repeat(skillFileLimits.maxFileBytes);
  assert.match(validateSkillFiles(Array.from({ length: 6 }, (_, index) => ({ path: `f${index}.txt`, content: big }))).error ?? "", /in total/);
});
