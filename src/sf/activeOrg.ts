// Port of ActiveOrg.kt: active org read from the sf CLI's own config files + status bar widgets.
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { readJson, workspaceRoot } from '../util';
import { output, run } from './runner';
import { OrgPicker } from './orgPicker';

export interface ActiveOrg {
    alias: string | null;
    username: string | null;
    fromProject: boolean;
}

export function activeOrgName(org: ActiveOrg | null): string {
    return org ? (org.alias ?? org.username ?? '') : '';
}

function text(obj: any, key: string): string | null {
    const value = obj?.[key];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function targetOrg(dir: string): string | null {
    return text(readJson(path.join(dir, '.sf', 'config.json')), 'target-org');
}

/** The project's own target-org wins; otherwise the global one applies. */
export function readActiveOrg(projectDir?: string, home: string = os.homedir()): ActiveOrg | null {
    const local = projectDir ? targetOrg(projectDir) : null;
    const target = local ?? targetOrg(home);
    if (!target) return null;
    const aliases = readJson(path.join(home, '.sfdx', 'alias.json'))?.orgs ?? {};
    const usernameOfAlias = text(aliases, target);
    if (usernameOfAlias) return { alias: target, username: usernameOfAlias, fromProject: local !== null };
    const alias = Object.keys(aliases).find(key => text(aliases, key) === target) ?? null;
    return { alias, username: target, fromProject: local !== null };
}

export class ActiveOrgStatusBar implements vscode.Disposable {
    private readonly orgItem: vscode.StatusBarItem;
    private readonly openItem: vscode.StatusBarItem;
    private readonly newItem: vscode.StatusBarItem;
    private timer?: NodeJS.Timeout;
    private org: ActiveOrg | null = null;
    private loadingOrgs = false;

    constructor() {
        this.orgItem = vscode.window.createStatusBarItem('simsforce.activeOrg', vscode.StatusBarAlignment.Left, 100);
        this.openItem = vscode.window.createStatusBarItem('simsforce.openOrg', vscode.StatusBarAlignment.Left, 99);
        this.newItem = vscode.window.createStatusBarItem('simsforce.newMenu', vscode.StatusBarAlignment.Left, 98);
        this.openItem.text = '$(link-external)';
        this.openItem.tooltip = 'Open the active Salesforce org in your browser';
        this.openItem.command = 'simsforce.openOrg';
        this.newItem.text = '$(add)';
        this.newItem.tooltip = 'SF: New';
        this.newItem.command = 'simsforce.newMenu';
        this.orgItem.command = 'simsforce.switchOrg';
        this.refresh();
        this.orgItem.show();
        this.openItem.show();
        this.newItem.show();
        // Polling also catches switches made in a terminal. It only reads two or three tiny files.
        this.timer = setInterval(() => this.refresh(), 2000);
    }

    setLoadingOrgs(loading: boolean): void {
        this.loadingOrgs = loading;
        this.update();
    }

    private refresh(): void {
        const latest = readActiveOrg(workspaceRoot());
        if (latest?.alias === this.org?.alias && latest?.username === this.org?.username && latest?.fromProject === this.org?.fromProject) return;
        this.org = latest;
        this.update();
    }

    private update(): void {
        this.orgItem.text = this.loadingOrgs ? '$(sync~spin) SF: loading orgs...' : `SF: ${activeOrgName(this.org) || 'no org'}`;
        if (!this.org) {
            this.orgItem.tooltip = 'No active Salesforce org. Click to choose one.';
        } else {
            const scope = this.org.fromProject ? 'set for this project' : 'global default';
            this.orgItem.tooltip = `Active Salesforce org: ${this.org.username} (${scope}). Click to switch.`;
        }
    }

    current(): ActiveOrg | null {
        this.refresh();
        return this.org;
    }

    dispose(): void {
        if (this.timer) clearInterval(this.timer);
        this.orgItem.dispose();
        this.openItem.dispose();
        this.newItem.dispose();
    }
}

/** Active org of the current workspace, or null. */
export function currentOrg(): ActiveOrg | null {
    return readActiveOrg(workspaceRoot());
}

/** Runs `sf org open`, optionally opening a specific page/flow/agent in its builder. */
export async function openOrg(files: string[] = []): Promise<void> {
    let org = currentOrg();
    if (!org) {
        await OrgPicker.open();
        org = currentOrg();
    }
    if (!org) return;
    const openable = ['.page', '.flexipage-meta.xml', '.flow-meta.xml', '.bot-meta.xml'];
    const root = workspaceRoot();
    const file = files.find(f => openable.some(ext => f.endsWith(ext)));
    const args = ['org', 'open'];
    if (file) {
        const rel = root ? path.relative(root, file).split(path.sep).join('/') : file;
        args.push('--source-file', rel);
    }
    return run('SF: Open', args, activeOrgName(org)).then(() => undefined);
}

export { output };
