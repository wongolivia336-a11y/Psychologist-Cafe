import assert from "node:assert/strict";
import { routeTurn } from "../src/lib/ai/agent";
import { normalizeTurnPlan, renderTurnPlan } from "../src/lib/ai/turn-plan";

const plan = normalizeTurnPlan(
  {
    kind: "question",
    observation: "桌面上的线条没有急着闭合。",
    question: "你先看见了哪一段？",
    pause: "short",
    sourceRefs: ["1", "99", "bad"],
    spatialCue: "paper",
  },
  1,
);

assert.deepEqual(plan.sourceRefs, ["1"]);
assert.match(renderTurnPlan(plan), /桌面上的线条/);

const silence = routeTurn({
  personaId: "lacan", topic: 0, notes: [],
  messages: [{ role: "user", content: "先不用回答，安静一会儿" }],
});
assert.equal(silence, "quiet");

console.log("TurnPlan smoke test passed");
