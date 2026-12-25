const path = require("node:path");
const fs = require("node:fs/promises");
function inside(root, filename) {
  const part = path.relative(root, filename);
  return (
    part &&
    part !== ".." &&
    !part.startsWith(".." + path.sep) &&
    !path.isAbsolute(part)
  );
}
function valid(name) {
  return (
    typeof name === "string" &&
    name.length <= 350 &&
    name
      .split("/")
      .every(
        (p) => p && p !== "." && p !== ".." && !/[\\:\x00-\x1f]/.test(p),
      ) &&
    /\.(?:[mc]?[jt]sx?|pyi?|cpp|cxx|cc|hpp|hxx|hh|h|ipp|java)$/i.test(name)
  );
}
async function locate(root, name) {
  if (!valid(name)) throw Error("Invalid module path.");
  const real = await fs.realpath(path.resolve(root, name));
  if (
    !inside(root, real) ||
    !valid(path.relative(root, real).split(path.sep).join("/")) ||
    !(await fs.stat(real)).isFile()
  )
    throw Error("File outside project or unavailable.");
  return real;
}
function validate(report) {
  const { nodes, edges } = report;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(edges) ||
    nodes.length > 600 ||
    edges.length > 100000
  )
    throw Error("Invalid report size.");
  const names = new Set(nodes.map((n) => n.id));
  if (
    names.size !== nodes.length ||
    nodes.some((n) => !valid(n.id)) ||
    edges.some(
      (e) =>
        !names.has(e.source) ||
        !names.has(e.target) ||
        !Number.isSafeInteger(e.line) ||
        e.line < 1,
    )
  )
    throw Error("Invalid report paths or edges.");
  return report;
}
function reverse(report, id) {
  const incoming = new Map(report.nodes.map((n) => [n.id, []]));
  for (const e of report.edges) incoming.get(e.target).push(e);
  const queue = [id],
    seen = new Map([[id, 0]]),
    rows = [];
  for (const target of queue) {
    for (const e of incoming.get(target) || []) {
      if (seen.has(e.source)) continue;
      const depth = seen.get(target) + 1;
      queue.push(e.source);
      seen.set(e.source, depth);
      rows.push({
        label: e.source,
        line: e.line,
        description:
          depth +
          " hop" +
          (depth === 1 ? "" : "s") +
          " · L" +
          e.line +
          " → " +
          target,
      });
    }
  }
  return rows;
}
module.exports = { inside, validate, locate, reverse };
