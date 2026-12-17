// The browser's completion rules must agree with the server's. Run with: node --test tests/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lessonComplete, milestoneComplete } from "../web/js/completion.js";

const cases = JSON.parse(readFileSync(new URL("completion_cases.json", import.meta.url)));
for (const c of cases.lesson_cases)
  test(`lesson: ${c.why}`, () => assert.equal(lessonComplete(cases.lesson, { ...cases.complete_lesson, ...c.change }), c.complete));
for (const c of cases.milestone_cases)
  test(`milestone: ${c.why}`, () => assert.equal(milestoneComplete(cases.milestone, { ...cases.complete_milestone, ...c.change }), c.complete));
