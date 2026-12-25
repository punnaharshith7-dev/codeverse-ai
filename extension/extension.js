const vscode = require("vscode");
const fs = require("node:fs/promises");
const path = require("node:path");
const { validate, locate, reverse, inside } = require("./graph");
const { window: ui, commands, Uri, Range } = vscode;
function activate(context) {
  let project;
  async function load() {
    const chosen = await ui.showOpenDialog({
      openLabel: "Select Codeverse analysis",
      filters: { Analysis: ["json"] },
      canSelectMany: false,
    });
    if (!chosen) return;
    const file = chosen[0];
    if (file.scheme !== "file") throw Error("Select a local analysis file.");
    const stat = await fs.stat(file.fsPath);
    if (!stat.isFile() || stat.size > 32 * 1024 ** 2)
      throw Error("Select an analysis JSON up to 32 MiB.");
    const report = validate(JSON.parse(await fs.readFile(file.fsPath, "utf8")));
    const folder = await ui.showOpenDialog({
      openLabel: "Choose matching source root",
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
    });
    if (!folder || folder[0].scheme !== "file") return;
    project = { report, root: await fs.realpath(folder[0].fsPath) };
    ui.showInformationMessage(
      "Loaded " +
        report.nodes.length +
        " modules. Use the matching checkout for accurate line numbers.",
    );
    return project;
  }
  async function reveal(root, rows, title) {
    if (!rows.length)
      return ui.showInformationMessage("No matches in this snapshot.");
    const row = await ui.showQuickPick(rows, {
      title,
      matchOnDescription: true,
    });
    if (!row) return;
    const filename = await locate(root, row.label);
    const line = (row.line || 1) - 1;
    await ui.showTextDocument(Uri.file(filename), {
      preview: true,
      selection: new Range(line, 0, line, 0),
    });
  }
  async function handle(action) {
    if (action === "load") return load();
    const active = ui.activeTextEditor?.document.uri;
    const data = project || (await load());
    if (!data) return;
    const { root, report } = data;
    if (action === "cycles" || action === "explore") {
      const rows = report.nodes
        .filter((n) => action === "explore" || n.cycle)
        .map((n) => ({
          label: n.id,
          description:
            (n.cycle ? "Cycle · " : "") +
            n.incoming +
            " importers · complexity " +
            n.complexity,
        }));
      return reveal(
        root,
        rows,
        action === "cycles" ? "Circular dependencies" : "Open module",
      );
    }
    const file =
      active?.scheme === "file" ? await fs.realpath(active.fsPath) : "";
    const id =
      file &&
      inside(root, file) &&
      path.relative(root, file).split(path.sep).join("/");
    if (!report.nodes.some((n) => n.id === id))
      throw Error("Open a module from the selected checkout first.");
    if (action === "impact")
      return reveal(root, reverse(report, id), "Potential impact of " + id);
    return reveal(
      root,
      report.edges
        .filter((e) => e.source === id)
        .map((e) => ({
          label: e.target,
          description: "Imported at L" + e.line,
        })),
      "Dependencies of " + id,
    );
  }
  for (const action of ["load", "explore", "impact", "imports", "cycles"]) {
    context.subscriptions.push(
      commands.registerCommand("codeverse." + action, () =>
        handle(action).catch((e) =>
          ui.showErrorMessage("Codeverse · " + e.message),
        ),
      ),
    );
  }
}
module.exports = { activate };
