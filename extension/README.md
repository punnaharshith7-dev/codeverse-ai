# Codeverse Explorer

In the Codeverse workspace select **Export → Analysis report · JSON**. In desktop VS Code use **Extensions → … → Install from VSIX** and choose the bundled package. Run **Codeverse: Load Analysis JSON** in the Command Palette, select the JSON file and choose the matching local source root. File paths must align with the paths in the report.

Run **Codeverse: Open Module** or **Codeverse: Inspect Circular Dependencies**. From an open module use the editor context menu to trace change impact or jump to an imported module. Select an affected file to navigate to the relevant import line. If the checkout changes, reanalyze and load the new report.

The extension reads a local report and opens files inside your chosen source root. It has no credentials or network service and executes no repository code. Reports remain in memory for this extension session. A stale checkout can give misleading paths or line numbers.

For development open this directory in VS Code and run the extension host. To package with Node 24, run `npx @vscode/vsce package --no-dependencies --allow-missing-repository` here.
