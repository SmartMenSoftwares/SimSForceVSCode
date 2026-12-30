// Port of ExecuteAnonymous.kt: saved scripts, Execute Anonymous memory/history and the editor window.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { fileExists, workspaceRoot } from '../util';
import { activeOrgName, ActiveOrg, currentOrg } from './activeOrg';
import { OrgPicker } from './orgPicker';
import { executeApex } from './actions';

export interface HistoryEntry { code: string; org: string; time: number }
interface Memory { code: string; history: HistoryEntry[] }

const MAX_HISTORY = 50;
const STATE_KEY = 'SfToolsAnonymousApex';

export class ScriptFolder {
    constructor(readonly folder: string, readonly extension: string) {}

    fileName(name: string): string {
        return name.trim().replace(new RegExp(`${this.extension.replace('.', '\\.')}$`), '') + this.extension;
    }

    pathFor(root: string, name: string): string {
        return path.join(root, this.folder, this.fileName(name));
    }

    nameProblem(name: string): string | null {
        const base = name.trim().replace(new RegExp(`${this.extension.replace('.', '\\.')}$`), '');
        if (!base.trim()) return 'Enter a file name';
        if (!/^\w[\w -]*$/.test(base)) return 'Use only letters, numbers, spaces, dashes and underscores';
        return null;
    }

    newFileProblem(root: string, name: string): string | null {
        return this.nameProblem(name)
            ?? (fileExists(this.pathFor(root, name)) ? `${this.fileName(name)} already exists in ${this.folder}` : null);
    }

    save(root: string, name: string, code: string): string {
        const file = this.pathFor(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, code, 'utf8');
        return file;
    }
}

export const ApexScripts = new ScriptFolder('scripts/apex', '.apex');
export const SoqlScripts = new ScriptFolder('scripts/soql', '.soql');

export class AnonymousApex {
    private memory: Memory = { code: '', history: [] };

    constructor(private readonly state: vscode.Memento) {
        const stored = state.get<Memory>(STATE_KEY);
        if (stored && typeof stored === 'object') {
            this.memory = {
                code: typeof stored.code === 'string' ? stored.code : '',
                history: Array.isArray(stored.history) ? stored.history.slice(0, MAX_HISTORY) : [],
            };
        }
    }

    get code(): string { return this.memory.code; }
    set code(value: string) {
        this.memory.code = value;
        this.persist();
    }

    get history(): HistoryEntry[] { return this.memory.history; }

    executed(code: string, org: string, time = Date.now()): void {
        this.memory.history = this.memory.history.filter(e => e.code.trim() !== code.trim());
        this.memory.history.unshift({ code, org, time });
        if (this.memory.history.length > MAX_HISTORY) this.memory.history.length = MAX_HISTORY;
        this.persist();
    }

    clearHistory(): void {
        this.memory.history = [];
        this.persist();
    }

    private persist(): void {
        void this.state.update(STATE_KEY, this.memory);
    }
}

function summary(code: string): string {
    const lines = code.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const first = lines.find(l => !l.startsWith('//')) ?? lines[0] ?? '';
    return first.length > 80 ? first.substring(0, 77) + '...' : first;
}

function prettyTime(time: number): string {
    return new Date(time).toLocaleString();
}

/** The Execute Anonymous dialog as an untitled Apex editor with History, Clear history and Save to file actions. */
export class ExecuteAnonymousWindow {
    private panel?: vscode.TextEditor;
    private statusItems: vscode.StatusBarItem[] = [];
    private commands: vscode.Disposable[] = [];
    private onDidClose?: vscode.Disposable;

    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly memory: AnonymousApex,
        private readonly org: ActiveOrg,
        private readonly initial: string,
    ) {}

    async open(): Promise<void> {
        const doc = await vscode.workspace.openTextDocument({ language: 'apex', content: this.initial.replace(/\r\n/g, '\n') });
        const editor = await vscode.window.showTextDocument(doc, { preview: false });
        this.panel = editor;
        this.updateStatusBar();
        this.registerActions();

        this.onDidClose = vscode.workspace.onDidCloseTextDocument(closed => {
            if (closed === editor.document) this.dispose();
        });
    }

    private updateStatusBar(): void {
        this.disposeStatus();
        const orgName = activeOrgName(this.org);
        const run = vscode.window.createStatusBarItem('simsforce.executeAnonymous.run', vscode.StatusBarAlignment.Right, 200);
        run.text = '$(play) Execute';
        run.tooltip = `Execute Anonymous Apex in ${orgName}`;
        run.command = 'simsforce.executeAnonymous.run';
        run.show();
        const history = vscode.window.createStatusBarItem('simsforce.executeAnonymous.history', vscode.StatusBarAlignment.Right, 199);
        history.text = `$(history) History (${this.memory.history.length})`;
        history.tooltip = 'Previously executed scripts';
        history.command = 'simsforce.executeAnonymous.history';
        history.show();
        this.statusItems = [run, history];
        if (this.memory.history.length > 0) {
            const clear = vscode.window.createStatusBarItem('simsforce.executeAnonymous.clearHistory', vscode.StatusBarAlignment.Right, 198);
            clear.text = '$(trash) Clear history';
            clear.command = 'simsforce.executeAnonymous.clearHistory';
            clear.show();
            this.statusItems.push(clear);
        }
    }

    private registerActions(): void {
        this.commands.push(
            vscode.commands.registerCommand('simsforce.executeAnonymous.run', () => this.execute()),
            vscode.commands.registerCommand('simsforce.executeAnonymous.history', () => this.showHistory()),
            vscode.commands.registerCommand('simsforce.executeAnonymous.clearHistory', () => this.clearHistory()),
        );
    }

    private code(): string {
        return this.panel?.document.getText() ?? '';
    }

    private async setCode(code: string): Promise<void> {
        if (!this.panel) return;
        const edit = new vscode.WorkspaceEdit();
        edit.replace(this.panel.document.uri, new vscode.Range(
            this.panel.document.positionAt(0),
            this.panel.document.positionAt(this.panel.document.getText().length)), code);
        await vscode.workspace.applyEdit(edit);
    }

    private async execute(): Promise<void> {
        const code = this.code();
        if (!code.trim()) { vscode.window.showWarningMessage('Enter some Apex code'); return; }
        this.memory.code = code;
        let saveAs: string | undefined;
        const save = await vscode.window.showQuickPick(['No', 'Save to file...'], {
            title: 'Execute Anonymous Apex', placeHolder: 'Save this script in scripts/apex?',
        });
        if (save === 'Save to file...') {
            const root = workspaceRoot();
            if (!root) return;
            const name = await vscode.window.showInputBox({
                title: 'Save Script',
                prompt: `Name, saved in ${ApexScripts.folder}:`,
                validateInput: n => ApexScripts.newFileProblem(root, n) ?? undefined,
            });
            if (!name) return;
            const existing = ApexScripts.pathFor(root, name);
            if (fileExists(existing)) {
                const replace = await vscode.window.showWarningMessage(
                    `${path.basename(existing)} already exists in ${ApexScripts.folder}. Replace it?`, { modal: true }, 'Replace');
                if (replace !== 'Replace') return;
            }
            saveAs = name;
        }
        this.memory.executed(code, activeOrgName(this.org));
        if (saveAs && workspaceRoot()) {
            try { ApexScripts.save(workspaceRoot()!, saveAs, code); }
            catch (error) { vscode.window.showErrorMessage(`Could not save ${saveAs}: ${(error as Error).message}`); }
        }
        await executeApex(this.org, code);
        this.updateStatusBar();
    }

    private async showHistory(): Promise<void> {
        type Item = vscode.QuickPickItem & { code: string };
        const items: Item[] = this.memory.history.map(entry => ({
            label: summary(entry.code) || '(empty)',
            description: `${entry.org}, ${prettyTime(entry.time)}`,
            detail: entry.code,
            code: entry.code,
        }));
        const picked = await vscode.window.showQuickPick(items, {
            title: 'Executed Before', matchOnDescription: true, matchOnDetail: true,
        });
        if (picked) await this.setCode(picked.code);
    }

    private async clearHistory(): Promise<void> {
        const answer = await vscode.window.showWarningMessage(
            `Remove all ${this.memory.history.length} scripts from the history? Saved files are kept.`,
            { modal: true }, 'Clear');
        if (answer === 'Clear') {
            this.memory.clearHistory();
            this.updateStatusBar();
        }
    }

    dispose(): void {
        if (currentWindow === this) currentWindow = undefined;
        this.onDidClose?.dispose();
        this.onDidClose = undefined;
        this.disposeStatus();
        for (const c of this.commands) c.dispose();
        this.commands = [];
        this.panel = undefined;
    }

    private disposeStatus(): void {
        for (const item of this.statusItems) item.dispose();
        this.statusItems = [];
    }
}

let currentWindow: ExecuteAnonymousWindow | undefined;

/** Entry point for the SF: New > Execute Anonymous action. */
export async function openExecuteAnonymous(context: vscode.ExtensionContext, memory: AnonymousApex): Promise<void> {
    currentWindow?.dispose();
    let org = currentOrg();
    if (!org) {
        await OrgPicker.open();
        org = currentOrg();
    }
    if (!org) return;
    const editor = vscode.window.activeTextEditor;
    let initial = memory.code;
    if (editor && ['.cls', '.trigger', '.apex'].includes(path.extname(editor.document.uri.fsPath).toLowerCase())) {
        const selected = editor.document.getText(editor.selection);
        if (selected.trim()) initial = selected;
    }
    currentWindow = new ExecuteAnonymousWindow(context, memory, org, initial);
    await currentWindow.open();
}
