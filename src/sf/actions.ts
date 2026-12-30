// Port of SfTools.kt actions, SfExecute.kt, SfCompare.kt and ExecuteAnonymous.kt's SfExecute helpers.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { isTestClass } from '../apex/lexer';
import { count as countQueries, withoutComments } from '../apex/soql';
import { documentText, relativeToRoot, workspaceRoot } from '../util';
import { activeOrgName, ActiveOrg, currentOrg } from './activeOrg';
import { OrgPicker, OrgType } from './orgPicker';
import { commandOutput, names, parseJsonOutput, run } from './runner';

/** Paths relative to the project root, so spaces in the path never reach the command. */
export function sourceDirArgs(files: string[]): string[] {
    const root = workspaceRoot();
    if (!root) return [];
    return files.flatMap(f => ['--source-dir', relativeToRoot(root, f)]);
}

function orgPreposition(org: ActiveOrg | null, preposition: string): string {
    return org ? ` ${preposition} ${activeOrgName(org)}` : '';
}

async function requireOrg(): Promise<ActiveOrg | null> {
    const org = currentOrg();
    if (org) return org;
    await OrgPicker.open();
    return currentOrg();
}

export async function deploy(files: string[]): Promise<void> {
    if (files.length === 0) return;
    await run('SF: Deploy', ['project', 'deploy', 'start', ...sourceDirArgs(files)],
        names(files) + orgPreposition(currentOrg(), 'to'));
}

export async function retrieve(files: string[]): Promise<void> {
    if (files.length === 0) return;
    await run('SF: Retrieve', ['project', 'retrieve', 'start', ...sourceDirArgs(files)],
        names(files) + orgPreposition(currentOrg(), 'from'));
}

/** Only Apex classes containing a real @isTest annotation are run. */
export function isTestFile(file: string): boolean {
    if (!file.toLowerCase().endsWith('.cls')) return false;
    const text = documentText(file);
    return text !== undefined && isTestClass(text);
}

export async function runTest(files: string[]): Promise<void> {
    const classes = [...new Set(files.filter(isTestFile).map(f => path.basename(f, '.cls')))];
    if (classes.length === 0) return;
    const args = ['apex', 'run', 'test', ...classes.flatMap(c => ['--class-names', c]),
        '--result-format', 'human', '--synchronous'];
    await run('SF: Run Test', args, classes.join(', ') + orgPreposition(currentOrg(), 'in'));
}

/** Passes code in a temporary file, because quotes and line breaks do not survive the Windows command line. */
export async function executeApex(org: ActiveOrg, code: string, detail = `in ${activeOrgName(org)}`,
                                  onExecuted?: (code: string, org: string) => void): Promise<void> {
    onExecuted?.(code, activeOrgName(org));
    const file = path.join(os.tmpdir(), `sf-execute-${Date.now()}-${Math.random().toString(36).slice(2)}.apex`);
    fs.writeFileSync(file, code, 'utf8');
    try {
        await run('SF: Execute Anonymous', ['apex', 'run', '--file', file, '--target-org', org.username ?? activeOrgName(org)], detail,
            { onDone: () => { try { fs.unlinkSync(file); } catch { /* ignore */ } } });
    } catch (error) {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
        throw error;
    }
}

export async function executeQuery(org: ActiveOrg, query: string, detail: string): Promise<void> {
    const file = path.join(os.tmpdir(), `sf-execute-${Date.now()}-${Math.random().toString(36).slice(2)}.soql`);
    fs.writeFileSync(file, query, 'utf8');
    try {
        await run('SF: Execute Query', ['data', 'query', '--file', file, '--target-org', org.username ?? activeOrgName(org)], detail,
            { onDone: () => { try { fs.unlinkSync(file); } catch { /* ignore */ } } });
    } catch (error) {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
        throw error;
    }
}

export function queryProblem(query: string): string | null {
    if (!query.trim()) return 'There is no query to execute.';
    if (countQueries(query) > 1) return 'Salesforce runs one query at a time. Select the one to execute, then try again.';
    return null;
}

/** Runs the selected text, or else the whole open document (including unsaved changes). */
export async function executeFile(file: string, onApexExecuted?: (code: string, org: string) => void): Promise<void> {
    if (!/\.(apex|soql)$/i.test(file)) return;
    if (fs.statSync(file).isDirectory()) return;
    const org = await requireOrg();
    if (!org) return;
    const editor = vscode.window.activeTextEditor;
    const selection = editor && editor.document.uri.fsPath === file ? editor.selection : undefined;
    const selected = selection && !selection.isEmpty ? editor!.document.getText(selection) : undefined;
    const text = selected?.trim() ? selected : documentText(file) ?? '';
    const detail = `${path.basename(file)} in ${activeOrgName(org)}`;
    if (file.toLowerCase().endsWith('.apex')) {
        if (!text.trim()) { vscode.window.showInformationMessage('There is no code to execute.', 'SF: Execute'); return; }
        await executeApex(org, text, detail, onApexExecuted);
        return;
    }
    const query = withoutComments(text);
    const problem = queryProblem(query);
    if (problem) { vscode.window.showInformationMessage(problem, 'SF: Execute'); return; }
    await executeQuery(org, query, detail);
}

// ---------- SF: Diff ----------

export interface FilePair { local: string | null; org: string | null }

function isSame(a: string, b: string): boolean {
    const bytesA = fs.readFileSync(a);
    const bytesB = fs.readFileSync(b);
    if (bytesA.equals(bytesB)) return true;
    const norm = (buf: Buffer) => buf.toString('utf8').replace(/\r\n/g, '\n').trimEnd();
    return norm(bytesA) === norm(bytesB);
}

function filesIn(fileOrDir: string): string[] {
    let stat: fs.Stats;
    try { stat = fs.statSync(fileOrDir); } catch { return []; }
    if (stat.isFile()) return [fileOrDir];
    const out: string[] = [];
    const visit = (dir: string): void => {
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            if (entry.name.startsWith('.')) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) visit(full);
            else if (entry.isFile()) out.push(full);
        }
    };
    visit(fileOrDir);
    return out;
}

function isMetadata(file: string): boolean {
    return !file.includes('/__tests__/') && !path.basename(file).startsWith('.')
        && !['jsconfig.json', 'tsconfig.json'].includes(path.basename(file));
}

/** True when all [parts] appear in [path] in the same order (project can add subfolders). */
function isWithin(parts: string[], pathParts: string[]): boolean {
    let i = 0;
    for (const part of parts) {
        while (i < pathParts.length && pathParts[i] !== part) i++;
        if (i === pathParts.length) return false;
        i++;
    }
    return true;
}

export function matchFiles(selected: string[], retrievedRoot: string): FilePair[] {
    const locals = [...new Set(selected.flatMap(filesIn))].filter(isMetadata);
    const orgFiles = filesIn(retrievedRoot).map(f => ({
        file: f,
        parts: path.relative(retrievedRoot, f).split(path.sep).join('/').replace(/^main\/default\//, '').split('/'),
    }));
    const pairs: FilePair[] = locals.map(local => {
        const localParts = local.split(/[\\/]/);
        const match = orgFiles.find(o => path.basename(o.file) === path.basename(local) && isWithin(o.parts, localParts));
        return { local, org: match?.file ?? null };
    });
    const matched = new Set(pairs.map(p => p.org).filter(Boolean));
    const folders = selected.filter(s => { try { return fs.statSync(s).isDirectory(); } catch { return false; } })
        .flatMap(filesIn).map(f => path.dirname(f).split(path.sep));
    const orgOnly = orgFiles.filter(o =>
        !matched.has(o.file) && folders.some(folder => isWithin(o.parts.slice(0, -1), folder))).map(o => o.file);
    return [...pairs, ...orgOnly.map(file => ({ local: null, org: file }))];
}

/** Error in `sf project retrieve start --json` output, or null when it succeeded. */
export function problemInRetrieve(output: string): string | null {
    try {
        const root = parseJsonOutput<any>(output);
        if (root?.result?.success === true) return null;
        return root?.message ?? 'the retrieve failed';
    } catch (error) {
        return (error as Error).message || output.trim() || 'sf returned nothing';
    }
}

export async function diffWithOrg(files: string[]): Promise<void> {
    await vscode.workspace.saveAll();
    const org = await requireOrg();
    if (!org || files.length === 0) return;
    // Keep retrieved files on disk while the diff editors are open; clean up older ones on the next diff.
    try {
        for (const old of fs.readdirSync(os.tmpdir())) {
            if (old.startsWith('sf-diff-')) {
                try { fs.rmSync(path.join(os.tmpdir(), old), { recursive: true, force: true }); } catch { /* in use */ }
            }
        }
    } catch { /* ignore */ }
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-diff-'));
    try {
        await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `Comparing with ${activeOrgName(org)}...`, cancellable: true },
            async (_progress, token) => {
                fs.mkdirSync(path.join(temp, 'force-app'), { recursive: true });
                fs.writeFileSync(path.join(temp, 'sfdx-project.json'),
                    JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }] }));
                const listed = await commandOutput(
                    ['project', 'generate', 'manifest', '--name', 'package', '--output-dir', temp, ...sourceDirArgs(files)],
                    300_000, undefined, token);
                if (token.isCancellationRequested) return;
                if (!fs.existsSync(path.join(temp, 'package.xml'))) {
                    throw new Error(listed.stderr.trim() || listed.stdout.trim() || 'Could not generate package.xml');
                }
                const output = await commandOutput(
                    ['project', 'retrieve', 'start', '--manifest', 'package.xml', '--target-org', org.username ?? activeOrgName(org), '--json'],
                    300_000, temp, token);
                if (token.isCancellationRequested) return;
                const problem = problemInRetrieve(output.stdout);
                if (problem) throw new Error(problem);
                const pairs = matchFiles(files, path.join(temp, 'force-app'));
                const changed = pairs.filter(p => !p.local || !p.org || !isSame(p.local, p.org));
                const result = pairs.length === 0 ? 'nothing to compare in the selection'
                    : changed.length === 0 ? `no differences from ${activeOrgName(org)}`
                    : `${changed.length} of ${pairs.length} files differ from ${activeOrgName(org)}`;
                vscode.window.showInformationMessage(`SF: Diff: ${result}`);
                if (changed.length === 0) return;
                for (const pair of changed) {
                    const title = `${path.basename(pair.local ?? pair.org!)} (org ↔ local)`;
                    await vscode.commands.executeCommand('vscode.diff',
                        pair.org ? vscode.Uri.file(pair.org) : vscode.Uri.parse('untitled:Not in org'),
                        pair.local ? vscode.Uri.file(pair.local) : vscode.Uri.parse('untitled:Not in this project'),
                        title, { preview: false });
                }
            },
        );
    } catch (error) {
        vscode.window.showErrorMessage(`SF: Diff: ${(error as Error).message}`);
    }
}

// ---------- SF: Delete ----------

export function deleteQuestion(files: string[], org: ActiveOrg, type?: OrgType): string {
    const shown = 10;
    const lines: string[] = [`Delete from the org ${activeOrgName(org)}`];
    if (org.alias) lines[0] += ` (${org.username})`;
    lines.push('and from this project?', '');
    for (const file of files.slice(0, shown)) {
        let line = path.basename(file);
        try {
            if (fs.statSync(file).isDirectory()) line += ` (folder, ${filesIn(file).length} files)`;
        } catch { /* ignore */ }
        lines.push(line);
    }
    if (files.length > shown) lines.push(`and ${files.length - shown} more`);
    if (type === 'Production') lines.push('', 'This is a PRODUCTION org.');
    lines.push('', "The org's copy cannot be restored from here.");
    return lines.join('\n');
}

export async function deleteSource(files: string[]): Promise<void> {
    const root = workspaceRoot();
    if (files.length === 0 || files.includes(root ?? '\0')) return;
    const org = await requireOrg();
    if (!org) return;
    const answer = await vscode.window.showWarningMessage(
        deleteQuestion(files, org, OrgPicker.cachedOrgType(org.username)), { modal: true }, 'Delete',
    );
    if (answer !== 'Delete') return;
    await run('SF: Delete',
        ['project', 'delete', 'source', '--no-prompt', '--target-org', org.username ?? activeOrgName(org), ...sourceDirArgs(files)],
        `${names(files)} from ${activeOrgName(org)}`);
}
