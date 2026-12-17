import test from "node:test";
import assert from "node:assert/strict";
import { TaskPlanner } from "../src/task-planner.mjs";
import { ToolPermissionEngine } from "../src/tool-permission-engine.mjs";

test("planner creates read-only project listing plan", () => {
  const plan = new TaskPlanner().plan("Tampilkan daftar proyek");
  assert.equal(plan.steps[0].tool, "project.list");
  assert.equal(plan.requiresConfirmation, false);
});

test("planner marks project creation as requiring confirmation", () => {
  const plan = new TaskPlanner().plan("Buat proyek AleStudio dengan deskripsi demo");
  assert.equal(plan.steps[0].tool, "project.create");
  assert.equal(plan.requiresConfirmation, true);
});

test("permission engine blocks writes until explicit confirmation", async () => {
  const engine = new ToolPermissionEngine();
  let changed = false;
  engine.register({ id: "write.test", risk: "write", run: async () => { changed = true; return "ok"; } });
  const preview = await engine.invoke("write.test", { value: 1 });
  assert.equal(preview.requiresConfirmation, true);
  assert.equal(changed, false);
  const result = await engine.invoke("write.test", { value: 1 }, { confirmed: true });
  assert.equal(result.executed, true);
  assert.equal(changed, true);
});
