# SimSForce (VS Code)

VS Code extension port of the SimSForce IntelliJ plugin for Salesforce development. It adds Salesforce CLI actions to the explorer and editor context menus, an active-org status bar, and Apex/SOQL/LWC language support.

## Features

### Salesforce commands

Right-click a file or folder in the Explorer, or right-click in the editor, to use the **SF: New** submenu and the SF commands below. Command output appears in the **Salesforce** output channel, with a running progress notification (Cancel stops only the local process; the org may still finish a deploy or delete) and a completed/failed notification. Use **SF: Show Output** to reopen the channel.

| Action | What it does |
|---|---|
| **SF: New** | Creates an Apex class, test class, trigger, Lightning web component, Aura component, Visualforce page or Visualforce component, and opens it. For a trigger, choose the object from a searchable list of the active org's objects. **SOQL Query** creates a `.soql` file in `scripts/soql`. **Execute Anonymous** runs Apex code in the active org, starting with the code you selected, or else the code from last time. **History** lists the last 50 scripts you ran in this project. Check **Save to file** to keep a script in `scripts/apex`. **Salesforce Project** creates a new project in a folder you choose, and opens it. |
| **SF: Execute** | Runs an `.apex` script or a `.soql` query in the active org. Runs the selected text, or the whole file when nothing is selected, including unsaved changes. Comments in a query are left out, because Salesforce rejects them. Scripts also appear in the Execute Anonymous history. Only shown for these files. |
| **SF: Deploy** | Deploys the selected files or folders. |
| **SF: Retrieve** | Retrieves the selected files or folders and opens them. |
| **SF: Diff** | Compares the selected files or folders with the active org. The org's version is on the left. Nothing in the project changes unless you edit the right side. |
| **SF: Run Test** | Runs the selected test classes. Only shown for Apex classes with `@isTest`. |
| **SF: Delete** | Deletes the selected files or folders from the active org **and** the project, after confirmation. |
| **SF: Open** | Opens the active org in your browser; with a Visualforce page, Lightning page, flow or agent selected, opens it in its builder. |

### Active org in the status bar

The status bar shows `SF: <org>` next to an open-in-browser button (open org in browser) and a `+` button (open **SF: New**).

- Hover the org name to see its username and whether it is set for this project or is your global default.
- Click the org name to open your org list, grouped into Current, Production, Sandbox, Scratch, Developer and Trial. Pick an org to make it this project's default.
- Search by name or type: `sandbox` shows all sandboxes, `sandbox acme` narrows them down.
- Choose **+ Add new org...** in the list to log in to another org in your browser. It becomes the active org.
- Switches made in a terminal show up within a few seconds. **SF: Refresh Org List** reloads the cached list.

The active org is read from `.sf/config.json` in the project, then from the home folder, and from `~/.sfdx/alias.json`. Access tokens are never stored or displayed.

### Apex / SOQL highlighting

`.cls`, `.trigger` and `.apex` files get separate semantic-token colors for keywords, types, DML, SOQL, platform classes, annotations, collections, objects, method calls and more. Fields have one color in queries and another in code. Colors follow VS Code's classic dark and light themes: in queries, keywords are white, fields and `USER_MODE` blue, objects teal, and bound variables light blue. Customize them with the standard **Editor: Semantic Token Colors** setting (`editor.semanticTokenColorCustomization`) using the `apex*` token types.

`.soql` files use the same colors, and Go to Definition works on their custom objects and fields.

### Apex completion

Typing in `.cls`, `.trigger` and `.apex` files suggests Apex keywords and types, visible local variables and parameters, class members (including inherited members), project classes, and built-in classes, `Trigger.*` members, and annotations. After `.` it suggests members of the receiver when its type can be resolved. Built-in Apex members come from local `.sfdx/tools/*/StandardApexLibrary` stubs when present, otherwise from a bundled standard-Apex stub index shipped with the extension (no VS Code Salesforce extensions required). For custom SObjects with metadata in the project, field names from `*.field-meta.xml` are suggested after `record.`. Inside a SOQL query it suggests query keywords and bound Apex variables. This is pattern-based, so it works on half-typed code but does not cover every Apex case.

### Go to Definition

**Ctrl+Click** (Cmd+Click on macOS), or press **F12**, on a name to open where it is declared:

- Apex classes, inner classes, constructors, methods, fields, variables and constants, including inherited members
- Custom objects and fields, if their metadata is in the project
- Built-in Salesforce classes such as `Database` and `ApexPages`, from the bundled stubs or `.sfdx/tools/*/StandardApexLibrary`

When there are several matches, such as overloaded methods, VS Code shows a list to choose from.

### Metadata XML

The Salesforce metadata namespace in `-meta.xml` and `package.xml` files is accepted without unbound-namespace warnings from VS Code's default XML support.

### Lightning Web Component templates

HTML files under `lwc/` accept LWC syntax: directives such as `lwc:if`, `if:true` and `for:each`, `{expressions}`, and component tags such as `lightning-button` and `c-my-component`. Misspelled directives and other HTML mistakes are still reported.

**Ctrl+Click** a name in an `{expression}` to open the field, getter or method in the component's `.js` or `.ts` file. Loop variables, such as `row` in `{row.name}`, open the `for:item`, `for:index` or `iterator:` that declares them.

In a component's `.js` or `.ts` file, do the same on the path of an import, or on the imported name:

- `"c/revenueUtility"` opens that component's script.
- `"@salesforce/apex/Utility.searchRecords"` opens the Apex method (both on the import path and on the imported identifier). `@salesforce/apexContinuation/` works the same way.
- `"@salesforce/schema/Object__c.Field__c"` opens the field's metadata file, if it is in the project. Without one, it opens the object's.

A name imported from another component, such as `showToast` above, opens where that component defines it. This works in the import and wherever the name is used.

### Aura, Visualforce and email templates

`.cmp`, `.app`, `.evt`, `.intf`, `.design`, `.auradoc`, `.tokens`, `.page`, `.component` and `.email` files open as HTML, with CSS and JavaScript inside them highlighted too. `{!expressions}` and `{#expressions}` have their own colors. Salesforce tags such as `<aura:if>` and `<apex:page>` are not flagged as unknown.

### SLDS and tag completion

In LWC `.html` templates and Aura/Visualforce markup files (`.cmp`, `.app`, `.page`, and the others above), `class` and `styleClass` attributes suggest Salesforce Lightning Design System (SLDS) classes — buttons, grids, spacing, typography, forms, cards, modals and more — filtered by what you type, including inside `{!...}` class expressions.

Typing after `<` suggests `lightning-*` tags in LWC, `aura:*`, `lightning:*` and `apex:*` tags in Aura/Visualforce, and project components (`c-my-card` from `lwc/myCard/myCard.html`, `c:myCmp` from Aura `myCmp.cmp`). Inside tags it suggests LWC directives (`lwc:if`, `if:true`, `for:each` and others) and Aura attributes (`aura:id`, plus `name`/`type`/`default` on `<aura:attribute>` and similar). Suggestions only appear in Salesforce markup files: plain `.html` files outside `lwc/` and HTML comments keep VS Code's normal completion.

### GitHub workflows

In `.yml` files under `.github/`, VS Code's built-in YAML and shell highlighting highlights `run:` scripts, and `${{ }}` expressions get their own colors.

## Requirements

- VS Code 1.96 or later.
- [Salesforce CLI](https://developer.salesforce.com/tools/salesforcecli) (`sf`) on your `PATH`, in a version that has `sf template generate` (run `sf update` if **SF: New** reports an unknown command). Restart VS Code after installing it.

If `sf` is installed under another name or location, set **SimSForce: Sf Command** (`simsforce.sfCommand`) in Settings. On Windows the extension runs `sf.cmd` through `cmd.exe /c`.

## Install

Install **SimSForce** from the VS Code Marketplace / Extensions view (`Cmd+Shift+X` on macOS, `Ctrl+Shift+X` on Windows/Linux).

To install a local build instead:
1. Build the extension (`npm run package`) or get `simsforce-<version>.vsix` from a teammate.
2. In VS Code, run **Extensions: Install from VSIX...** from the Command Palette.
3. Select the `.vsix` file and reload the window if asked.

If you have another Apex extension installed, disable its file association for `.cls`, `.trigger` and `.apex` so this extension's highlighting and completion are used.

## Development

Run these from the extension root:

| Command | Result |
|---|---|
| `npm install` | Installs dependencies |
| `npm run compile` | Compiles TypeScript into `out/` |
| `npm test` | Runs the test suite (uses a lightweight `vscode` API mock in Node) |
| `npm run package` | Creates `simsforce-<version>.vsix` with `@vscode/vsce` |

`@vscode/vsce` needs Node 20+; run `nvm use 24` first if your default Node is older.

## Limitations

- There is no Find Usages or rename support. Error checking covers only what is described above.
- Go to Definition reads code patterns rather than compiling it, so some complex expressions have no target. `String`, `List`, `Map`, standard fields and managed package code have no source to open.
- In LWC templates, members inherited from another component or a mixin, and properties of data such as `name` in `{row.name}`, have no target.
- VS Code's JavaScript/TypeScript service may gray out component members that are used only in an LWC template as unused.
- The first time you open the org list in a project, it can take 15 seconds or more to load. After that it is remembered until you choose **SF: Refresh Org List**, add an org, or reopen the window.
- Sandbox login uses `test.salesforce.com`. If your sandbox requires a My Domain login, change the URL in `src/sf/orgPicker.ts`.

## License

[Apache License 2.0](LICENSE). Port of [SimSForce for IntelliJ IDEA](https://github.com/SmartMenSoftwares/SimSForce), based on the JetBrains IntelliJ Platform Plugin Template.
