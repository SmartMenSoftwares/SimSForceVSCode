"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
// Lightweight test runner for the VS Code port. Mocks the `vscode` API so the logic can run in plain Node.
const assert = __importStar(require("assert"));
const fs = __importStar(require("fs"));
const Module = __importStar(require("module"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
// ---------- Minimal vscode mock ----------
class Position {
    line;
    character;
    constructor(line, character) {
        this.line = line;
        this.character = character;
    }
}
class Range {
    start;
    end;
    constructor(start, end) {
        this.start = start;
        this.end = end;
    }
}
class Selection extends Range {
}
class Location {
    uri;
    range;
    constructor(uri, range) {
        this.uri = uri;
        this.range = range;
    }
}
class SemanticTokensBuilder {
    data = [];
    prevLine = 0;
    prevChar = 0;
    push(line, char, length, type, modifiers = 0) {
        this.data.push(line - this.prevLine, line === this.prevLine ? char - this.prevChar : char, length, type, modifiers);
        this.prevLine = line;
        this.prevChar = char;
    }
    build() { return { data: new Uint32Array(this.data) }; }
}
class CompletionItem {
    label;
    kind;
    additionalTextEdits;
    detail;
    range;
    insertText;
    constructor(label, kind) {
        this.label = label;
        this.kind = kind;
    }
}
class SnippetString {
    value;
    constructor(value) {
        this.value = value;
    }
}
class WorkspaceEdit {
    edits = [];
    replace(range, newText) { this.edits.push({ range, newText }); }
    get() { return this.edits; }
}
const vscodeMock = {
    Uri: {
        file: (fsPath) => ({ fsPath, scheme: 'file', toString: () => `file://${fsPath}` }),
        parse: (value) => ({ fsPath: value, scheme: 'untitled', toString: () => value }),
    },
    Position, Range, Selection, Location, SemanticTokensBuilder, CompletionItem, SnippetString, WorkspaceEdit,
    CompletionItemKind: { Text: 0, Method: 1, Function: 2, Constructor: 3, Field: 4, Variable: 5, Class: 6,
        Interface: 7, Module: 8, Property: 9, Unit: 10, Value: 11, Enum: 12, Keyword: 13, Snippet: 14,
        Color: 15, File: 16, Reference: 17, Folder: 18, EnumMember: 19, Constant: 20, Struct: 21,
        Event: 22, Operator: 23, TypeParameter: 24 },
    QuickPickItemKind: { Separator: -1, Default: 0 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
    workspace: {
        workspaceFolders: [],
        textDocuments: [],
        getConfiguration: () => ({ get: (_key, fallback) => fallback }),
        onDidSaveTextDocument: () => ({ dispose() { } }),
        onDidCreateFiles: () => ({ dispose() { } }),
        onDidDeleteFiles: () => ({ dispose() { } }),
        onDidChangeWorkspaceFolders: () => ({ dispose() { } }),
        saveAll: async () => true,
        openTextDocument: async () => ({}),
    },
    window: {
        activeTextEditor: undefined,
        createOutputChannel: () => ({ show() { }, clear() { }, append() { }, appendLine() { }, dispose() { } }),
        createStatusBarItem: () => ({ show() { }, dispose() { } }),
        showInformationMessage: async () => undefined,
        showWarningMessage: async () => undefined,
        showErrorMessage: async () => undefined,
        withProgress: async (_options, task) => task({ report() { } }, { isCancellationRequested: false,
            onCancellationRequested: () => ({ dispose() { } }) }),
    },
    commands: { registerCommand: () => ({ dispose() { } }), executeCommand: async () => undefined },
    languages: {},
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'vscode')
        return vscodeMock;
    return originalLoad.call(this, request, ...rest);
};
// ---------- Helpers ----------
const tests = [];
function test(name, fn) { tests.push([name, fn]); }
function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'simsforce-test-')); }
function doc(text, file = '/project/Test.cls') {
    return {
        uri: vscodeMock.Uri.file(file),
        getText: (range) => range ? text.substring(docOffset(text, range.start), docOffset(text, range.end)) : text,
        offsetAt: (pos) => docOffset(text, pos),
        positionAt: (offset) => docPosition(text, offset),
    };
}
function docOffset(text, pos) {
    let line = 0;
    let char = 0;
    for (let i = 0; i < text.length; i++) {
        if (line === pos.line && char === pos.character)
            return i;
        if (text[i] === '\n') {
            line++;
            char = 0;
        }
        else
            char++;
    }
    return text.length;
}
function docPosition(text, offset) {
    let line = 0;
    let char = 0;
    for (let i = 0; i < offset && i < text.length; i++) {
        if (text[i] === '\n') {
            line++;
            char = 0;
        }
        else
            char++;
    }
    return new Position(line, char);
}
function setWorkspace(root) {
    vscodeMock.workspace.workspaceFolders = [{ uri: vscodeMock.Uri.file(root) }];
}
// ---------- Tests ----------
test('Apex outline finds classes, members and variables', () => {
    const { ApexOutline } = require('../src/apex/outline');
    const text = `public class Foo {
        private Integer count;
        public void bar(String value) {
            Integer local = 1;
        }
        public class Inner {}
    }`;
    const outline = new ApexOutline(text);
    const names = outline.declarations.map((d) => d.name);
    assert.ok(names.includes('Foo'), 'class Foo');
    assert.ok(names.includes('count'), 'field count');
    assert.ok(names.includes('bar'), 'method bar');
    assert.ok(names.includes('local'), 'local variable');
    assert.ok(names.includes('Inner'), 'inner class');
});
test('Incomplete Apex code never throws', () => {
    const { ApexOutline } = require('../src/apex/outline');
    const { ApexResolver } = require('../src/apex/resolver');
    const { ApexSemanticTokensProvider } = require('../src/apex/highlighting');
    const { ApexCompletionProvider } = require('../src/apex/completion');
    const root = tempDir();
    setWorkspace(root);
    const resolver = new ApexResolver(path.join(__dirname, '..'));
    const provider = new ApexSemanticTokensProvider(resolver);
    const completion = new ApexCompletionProvider(resolver);
    const incomplete = [
        '', 'public ', 'public class ', 'List<', 'for (', 'SELECT ', '[SELECT Id FROM ',
        'System.debug(', 'Account a = new ', 'if (x == ', '@', '/* unterminated', "'unterminated",
    ];
    for (const text of incomplete) {
        const d = doc(text, path.join(root, 'Broken.cls'));
        new ApexOutline(text);
        assert.doesNotThrow(() => provider.provideDocumentSemanticTokens(d), text);
        assert.doesNotThrow(() => completion.provideCompletionItems(d, new Position(0, text.length)), text);
        assert.doesNotThrow(() => resolver.resolve(d.uri.fsPath, text.length), text);
    }
});
test('SOQL comment removal and query counting', () => {
    const { count, withoutComments } = require('../src/apex/soql');
    const text = `-- comment\nSELECT Id, Name FROM Account /* inline */ WHERE Name = 'x'`;
    assert.strictEqual(count(text), 1);
    assert.ok(!withoutComments(text).includes('comment'));
    assert.ok(!withoutComments(text).includes('inline'));
    assert.strictEqual(count('SELECT Id FROM Account; SELECT Id FROM Contact'), 2);
});
test('Bundled standard Apex stubs load', () => {
    const { ApexStandardLibrary } = require('../src/apex/standardLibrary');
    const library = new ApexStandardLibrary(path.join(__dirname, '..'));
    assert.ok(library.allClassNames().length > 100, 'has bundled class index');
    assert.ok(library.hasType('String'), 'String stub exists');
    assert.ok(library.members('String').some((m) => m.name.toLowerCase() === 'substring'), 'String.substring');
    assert.ok(library.members('List').some((m) => m.name.toLowerCase() === 'size'), 'List.size');
});
test('Semantic tokens keep SOQL colors distinct', () => {
    const { ApexSemanticTokensProvider, APEX_TOKEN_TYPES } = require('../src/apex/highlighting');
    const { ApexResolver } = require('../src/apex/resolver');
    const root = tempDir();
    setWorkspace(root);
    const file = path.join(root, 'Query.soql');
    const text = 'SELECT Id, Name FROM Account WHERE Name = :names';
    const provider = new ApexSemanticTokensProvider(new ApexResolver(path.join(__dirname, '..')));
    const tokens = provider.provideDocumentSemanticTokens(doc(text, file)).data;
    const typeOf = (offset) => {
        const textBefore = text.substring(0, offset);
        const pos = docPosition(text, offset);
        for (let i = 0; i < tokens.length; i += 5) {
            if (tokens[i] === pos.line && tokens[i + 1] === pos.character)
                return APEX_TOKEN_TYPES[tokens[i + 3]];
        }
        return `missing at ${textBefore.length}`;
    };
    assert.strictEqual(typeOf(text.indexOf('SELECT')), 'apexSoql');
    assert.strictEqual(typeOf(text.indexOf('Id,')), 'apexQueryField');
    assert.strictEqual(typeOf(text.indexOf('Account')), 'apexCustomObject');
    assert.strictEqual(typeOf(text.indexOf(':names') + 1), 'apexIdentifier');
});
test('Active org reads project config, global config and aliases', () => {
    const { readActiveOrg } = require('../src/sf/activeOrg');
    const home = tempDir();
    const project = tempDir();
    fs.mkdirSync(path.join(home, '.sf'), { recursive: true });
    fs.mkdirSync(path.join(project, '.sf'), { recursive: true });
    fs.writeFileSync(path.join(home, '.sfdx', 'alias.json'), JSON.stringify({
        orgs: { dev: 'dev@example.com', prod: 'prod@example.com' },
    }));
    fs.mkdirSync(path.join(home, '.sfdx'), { recursive: true });
    fs.writeFileSync(path.join(home, '.sfdx', 'alias.json'), JSON.stringify({
        orgs: { dev: 'dev@example.com', prod: 'prod@example.com' },
    }));
    fs.writeFileSync(path.join(home, '.sf', 'config.json'), JSON.stringify({ 'target-org': 'prod' }));
    assert.deepStrictEqual(readActiveOrg(project, home), { alias: 'prod', username: 'prod@example.com', fromProject: false });
    fs.writeFileSync(path.join(project, '.sf', 'config.json'), JSON.stringify({ 'target-org': 'dev@example.com' }));
    assert.deepStrictEqual(readActiveOrg(project, home), { alias: 'dev', username: 'dev@example.com', fromProject: true });
    assert.strictEqual(readActiveOrg(undefined, home)?.fromProject, false);
});
test('Org list parsing and ordering', () => {
    const { parseOrgs, orgLabel, orgSection } = require('../src/sf/orgPicker');
    const json = JSON.stringify({
        result: {
            nonScratchOrgs: [{ username: 'prod@example.com', alias: 'prod', isDefaultUsername: false }],
            scratchOrgs: [{ username: 'scratch@example.com', isScratch: true, isDefaultUsername: true }],
            sandboxes: [{ username: 'test@example.com', alias: 'dev', isSandbox: true }],
        },
    });
    const orgs = parseOrgs(json);
    assert.strictEqual(orgs.length, 3);
    assert.strictEqual(orgs[0].username, 'scratch@example.com');
    assert.strictEqual(orgSection(orgs[0]), 'Current');
    assert.ok(orgLabel(orgs[0]).includes('scratch'));
    assert.strictEqual(orgs.find((o) => o.username === 'test@example.com').type, 'Sandbox');
});
test('SF: New validation, arguments and target folder', () => {
    const { NEW_COMPONENTS, problemWith, argumentsFor, targetFolder } = require('../src/sf/newComponent');
    assert.ok(problemWith(NEW_COMPONENTS.APEX_CLASS, 'Bad_Name')?.includes('two in a row'));
    assert.ok(problemWith(NEW_COMPONENTS.LWC, 'MyCard')?.includes('lowercase'));
    assert.strictEqual(problemWith(NEW_COMPONENTS.APEX_CLASS, 'InvoiceService'), null);
    const args = argumentsFor(NEW_COMPONENTS.APEX_CLASS, 'InvoiceService', 'force-app/main/default/classes', 'DefaultApexClass', null);
    assert.deepStrictEqual(args, [
        'template', 'generate', 'apex', 'class', '--name', 'InvoiceService',
        '--output-dir', 'force-app/main/default/classes', '--template', 'DefaultApexClass',
    ]);
    const root = tempDir();
    fs.mkdirSync(path.join(root, 'force-app', 'main', 'default', 'classes'), { recursive: true });
    fs.writeFileSync(path.join(root, 'sfdx-project.json'), JSON.stringify({
        packageDirectories: [{ path: 'force-app', default: true }],
    }));
    assert.strictEqual(targetFolder(NEW_COMPONENTS.APEX_CLASS, root, path.join(root, 'force-app', 'main', 'default', 'classes')), 'force-app/main/default/classes');
    assert.strictEqual(targetFolder(NEW_COMPONENTS.APEX_CLASS, root, path.join(root, 'force-app')), 'force-app/main/default/classes');
    assert.strictEqual(targetFolder(NEW_COMPONENTS.APEX_CLASS, root), 'force-app/main/default/classes');
});
test('New project folder validation', () => {
    const { nameProblem, locationProblem } = require('../src/sf/newProject');
    const parent = tempDir();
    const project = path.join(parent, 'MyProject');
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, 'sfdx-project.json'), '{}');
    assert.strictEqual(nameProblem('My.Project') !== null, true);
    assert.strictEqual(nameProblem('MyProject'), null);
    assert.ok(locationProblem(path.join(parent, 'Other'), 'X')?.includes('existing folder'));
    assert.ok(locationProblem(project, 'NewOne')?.includes('outside'));
    assert.strictEqual(locationProblem(parent, 'NewOne'), null);
    assert.ok(locationProblem(parent, 'MyProject')?.includes('already exists'));
});
test('ScriptFolder and Execute Anonymous history', () => {
    const { ApexScripts, AnonymousApex } = require('../src/sf/scripts');
    const root = tempDir();
    assert.ok(ApexScripts.newFileProblem(root, 'Bad/Name'));
    assert.strictEqual(ApexScripts.newFileProblem(root, 'Hello'), null);
    const file = ApexScripts.save(root, 'Hello', 'System.debug(1);');
    assert.ok(fs.existsSync(file));
    assert.ok(file.endsWith(path.join('scripts', 'apex', 'Hello.apex')));
    assert.ok(ApexScripts.newFileProblem(root, 'Hello')?.includes('already exists'));
    const store = new Map();
    const state = { get: (k) => store.get(k), update: async (k, v) => { store.set(k, v); } };
    const memory = new AnonymousApex(state);
    memory.executed('System.debug(1);', 'dev');
    memory.executed('System.debug(2);', 'dev');
    memory.executed('System.debug(1);', 'prod');
    assert.strictEqual(memory.history.length, 2);
    assert.strictEqual(memory.history[0].org, 'prod');
    assert.strictEqual(memory.history[1].code, 'System.debug(2);');
    assert.strictEqual(new AnonymousApex(state).history.length, 2);
    memory.clearHistory();
    assert.strictEqual(memory.history.length, 0);
});
test('SF: Execute query problem and diff helpers', () => {
    const { queryProblem, problemInRetrieve, deleteQuestion } = require('../src/sf/actions');
    assert.strictEqual(queryProblem('   '), 'There is no query to execute.');
    assert.ok(queryProblem('SELECT Id FROM Account; SELECT Id FROM Contact')?.includes('one query at a time'));
    assert.strictEqual(queryProblem('SELECT Id FROM Account'), null);
    assert.strictEqual(problemInRetrieve('{"result":{"success":true}}'), null);
    assert.strictEqual(problemInRetrieve('{"message":"Some components not found","result":{"success":false}}'), 'Some components not found');
    assert.ok(deleteQuestion(['/tmp/Foo.cls'], { alias: 'dev', username: 'dev@example.com', fromProject: true }, 'Production')
        .includes('PRODUCTION'));
});
test('Trigger object parsing and search', () => {
    const { TriggerObjects } = require('../src/sf/triggerObjects');
    const objects = TriggerObjects.parse(JSON.stringify({
        result: { records: [
                { QualifiedApiName: 'Account', Label: 'Account' },
                { QualifiedApiName: 'Invoice__c', Label: 'Invoice' },
                { QualifiedApiName: 'Invoice__ChangeEvent', Label: 'Invoice Change Event' },
            ] },
    }));
    assert.strictEqual(objects.length, 3);
    const found = TriggerObjects.search(objects, 'invoice');
    assert.strictEqual(found[0].name, 'Invoice__c');
    assert.ok(found.some((o) => o.name === 'Invoice__ChangeEvent'));
});
test('LWC script members, imports and exports', () => {
    const { LwcScript } = require('../src/lwc/script');
    const script = new LwcScript(`
        import { getRecord } from 'lightning/uiRecordApi';
        import { showToast } from 'c/revenueUtility';
        export { helper as publicHelper };
        export default class MyCard {
            @api recordId;
            @wire(getRecord) record;
            get total() { return 1; }
            handleSort() {}
        }
    `);
    assert.ok(script.find('recordId') !== undefined);
    assert.ok(script.find('total') !== undefined);
    assert.ok(script.find('handleSort') !== undefined);
    assert.strictEqual(script.imports.length, 2);
    assert.strictEqual(script.imports[1].source, 'c/revenueUtility');
    assert.strictEqual(script.exports[0].names[0].name, 'helper');
});
test('LWC template expression and loop variable resolution', () => {
    const { LwcResolver, rootNameAt, parseHtmlTags } = require('../src/lwc/template');
    const root = tempDir();
    const lwc = path.join(root, 'lwc', 'myCard');
    fs.mkdirSync(lwc, { recursive: true });
    fs.writeFileSync(path.join(lwc, 'myCard.js'), 'export default class MyCard { get total() { return 1; } }');
    const template = '<template><p>{total}</p><template for:each={rows} for:item="row"><p>{row.name}</p></template></template>';
    fs.writeFileSync(path.join(lwc, 'myCard.html'), template);
    setWorkspace(root);
    vscodeMock.workspace.textDocuments.length = 0;
    assert.strictEqual(rootNameAt(template, template.indexOf('total')), 'total');
    assert.strictEqual(rootNameAt(template, template.indexOf('row.name')), 'row');
    assert.strictEqual(rootNameAt(template, template.indexOf('name}') - 1), undefined);
    assert.strictEqual(parseHtmlTags(template).length, 1);
    assert.ok(LwcResolver.readsMember(template, 'total'));
    assert.ok(!LwcResolver.readsMember(template, 'name'));
    const resolved = LwcResolver.resolve(path.join(lwc, 'myCard.html'), template.indexOf('total'));
    assert.ok(resolved && resolved.file.endsWith('myCard.js'));
    const loop = LwcResolver.resolve(path.join(lwc, 'myCard.html'), template.indexOf('row.name'));
    assert.ok(loop && loop.file.endsWith('myCard.html'));
});
test('Markup completion respects file scope and replaces partial tokens', () => {
    const { MarkupCompletionProvider, SLDS_CLASSES } = require('../src/lwc/completion');
    const root = tempDir();
    setWorkspace(root);
    const provider = new MarkupCompletionProvider();
    const lwcFile = path.join(root, 'lwc', 'myCard', 'myCard.html');
    const text = '<template><div class="slds-butt"><lightning-car';
    const items = provider.provideCompletionItems(doc(text, lwcFile), new Position(0, text.length));
    assert.ok(items.some((i) => i.label === 'slds-button'));
    assert.ok(items.every((i) => i.range.start.character < text.length));
    const tagText = '<template><lightning-car';
    const tagItems = provider.provideCompletionItems(doc(tagText, lwcFile), new Position(0, tagText.length));
    assert.ok(tagItems.some((i) => i.label === 'lightning-card'));
    assert.strictEqual(tagItems.find((i) => i.label === 'lightning-card').range.start.character, 10);
    // Plain HTML outside lwc/ gets no Salesforce completion
    const plainText = '<div class="slds-butt">';
    assert.strictEqual(provider.provideCompletionItems(doc(plainText, path.join(root, 'plain.html')), new Position(0, plainText.length)).length, 0);
    // Comments get none
    const commentText = '<template><!-- <lightning-car';
    assert.strictEqual(provider.provideCompletionItems(doc(commentText, lwcFile), new Position(0, commentText.length)).length, 0);
    assert.ok(SLDS_CLASSES.length > 300);
});
test('Salesforce markup and GitHub workflow semantic tokens', () => {
    const { SalesforceMarkupSemanticTokensProvider, MARKUP_TOKEN_TYPES } = require('../src/sf/markupHighlighting');
    const provider = new SalesforceMarkupSemanticTokensProvider();
    const markup = '<aura:component>{!v.name + 1}</aura:component>';
    const tokens = provider.provideDocumentSemanticTokens(doc(markup, '/project/Cmp.cmp')).data;
    const types = new Set();
    for (let i = 0; i < tokens.length; i += 5)
        types.add(tokens[i + 3]);
    assert.ok(types.has(MARKUP_TOKEN_TYPES.indexOf('sfExpressionDelimiter')));
    assert.ok(types.has(MARKUP_TOKEN_TYPES.indexOf('sfExpressionField')));
    assert.ok(types.has(MARKUP_TOKEN_TYPES.indexOf('sfExpressionNumber')));
    const yaml = 'run: echo ${{ github.ref }}';
    const gh = provider.provideDocumentSemanticTokens(doc(yaml, '/project/.github/workflows/ci.yml')).data;
    const ghTypes = new Set();
    for (let i = 0; i < gh.length; i += 5)
        ghTypes.add(gh[i + 3]);
    assert.ok(ghTypes.has(MARKUP_TOKEN_TYPES.indexOf('ghExpressionDelimiter')));
    assert.ok(ghTypes.has(MARKUP_TOKEN_TYPES.indexOf('ghExpressionField')));
});
// ---------- Run ----------
(async () => {
    let passed = 0;
    let failed = 0;
    for (const [name, fn] of tests) {
        try {
            await fn();
            passed++;
            console.log(`  ✓ ${name}`);
        }
        catch (error) {
            failed++;
            console.error(`  ✗ ${name}\n    ${error.stack ?? error}`);
        }
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    if (failed > 0)
        process.exitCode = 1;
})();
//# sourceMappingURL=runTests.js.map