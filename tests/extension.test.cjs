const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const { validate, reverse, locate } = require("../extension/graph");
const { project, impacts } = require("../web/preview/sample.json");
test("extension import chains agree with saved impact results", () => {
  const report = validate(project.report);
  for (const node of report.nodes) {
    const rows = reverse(report, node.id);
    assert.deepEqual(
      rows.map((r) => r.label).sort(),
      Object.keys(impacts[node.id].distance)
        .filter((id) => id !== node.id)
        .sort(),
    );
    for (const row of rows)
      assert.ok(
        report.edges.find((e) => e.line === row.line && e.source === row.label),
      );
  }
});
test("extension rejects malformed inputs and traversal outside the chosen root", async () => {
  assert.throws(() => validate({ nodes: [{ id: "../x.ts" }], edges: [] }));
  assert.throws(() =>
    validate({
      nodes: [{ id: "x.ts" }],
      edges: [{ source: "x.ts", target: "y.ts", line: 2 }],
    }),
  );
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "codeverse-"));
  try {
    const root = path.join(tmp, "src");
    await fs.mkdir(root);
    await fs.writeFile(path.join(tmp, "secret.ts"), "");
    await assert.rejects(locate(root, "../secret.ts"));
  } finally {
    await fs.rm(tmp, { recursive: true });
  }
});
test("extension rejects links outside the chosen root", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "codeverse-"));
  try {
    const root = path.join(tmp, "src");
    await fs.mkdir(root);
    await fs.writeFile(path.join(tmp, "secret.ts"), "");
    try {
      await fs.symlink("../secret.ts", path.join(root, "x.ts"));
    } catch (error) {
      if (process.platform === "win32" && ["EPERM", "EACCES"].includes(error.code)) {
        t.skip("Windows symlink privilege is unavailable in this environment");
        return;
      }
      throw error;
    }
    await assert.rejects(locate(root, "x.ts"));
  } finally {
    await fs.rm(tmp, { recursive: true });
  }
});
