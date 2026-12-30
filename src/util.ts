import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

export function workspaceRoot(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

/** Forward-slash path relative to the workspace root (used for every --source-dir argument). */
export function relativeToRoot(root: string, file: string): string {
    const rel = path.relative(root, file);
    return rel.length === 0 ? '.' : rel.split(path.sep).join('/');
}

export function readJson(file: string): any | undefined {
    try {
        if (!fs.statSync(file).isFile()) return undefined;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return undefined;
    }
}

export function readText(file: string): string | undefined {
    try {
        return fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : undefined;
    } catch {
        return undefined;
    }
}

export function walkFiles(dir: string): string[] {
    const out: string[] = [];
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkFiles(full));
        else if (entry.isFile()) out.push(full);
    }
    return out;
}

export function fileExists(file: string): boolean {
    try { return fs.statSync(file).isFile(); } catch { return false; }
}

export function dirExists(dir: string): boolean {
    try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

/** Finds a file with this name anywhere under root, skipping hidden tool folders. */
export function findFilesNamed(root: string, name: string, skipTools = true): string[] {
    const found: string[] = [];
    const toolFolders = new Set(['.sfdx', '.sf', '.history']);
    function visit(dir: string): void {
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            if (skipTools && toolFolders.has(entry.name)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== '.git') visit(full);
            } else if (entry.isFile() && entry.name === name) {
                found.push(full);
            }
        }
    }
    visit(root);
    return found;
}

export function durationLabel(startMs: number): string {
    const seconds = Math.floor((Date.now() - startMs) / 1000);
    return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** "Foo.cls" or "3 items". */
export function namesLabel(files: string[]): string {
    return files.length === 1 ? path.basename(files[0]) : `${files.length} items`;
}

/** VS Code selection arguments: `(uri, selectedUris?)` from explorer, `(uri)` from editor. */
export function selectedFiles(args: any[] | undefined): string[] {
    const uris: vscode.Uri[] = [];
    const list = Array.isArray(args) ? args : [];
    const second = list[1];
    if (Array.isArray(second) && second.length > 0 && second.every(u => u instanceof vscode.Uri)) {
        uris.push(...second);
    } else if (list[0] instanceof vscode.Uri) {
        uris.push(list[0]);
    } else if (vscode.window.activeTextEditor) {
        uris.push(vscode.window.activeTextEditor.document.uri);
    }
    return [...new Set(uris.map(u => u.fsPath))];
}

/** The editor's text (including unsaved changes) when the document is open, else disk. */
export function documentText(file: string): string | undefined {
    const uri = vscode.Uri.file(file);
    const open = vscode.workspace.textDocuments.find(d => d.uri.fsPath === uri.fsPath);
    if (open) return open.getText();
    return readText(file);
}

export function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
