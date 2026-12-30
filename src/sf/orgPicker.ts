// Port of SwitchOrg.kt: org list parsing, caching and the searchable org picker.
import * as vscode from 'vscode';
import { commandOutput, parseJsonOutput, run } from './runner';
import { activeOrgName, ActiveOrgStatusBar, currentOrg } from './activeOrg';

export type OrgType = 'Production' | 'Sandbox' | 'Scratch' | 'Developer' | 'Trial' | 'Other';
const TYPE_ORDER: Record<OrgType, number> = {
    Production: 0, Sandbox: 1, Scratch: 2, Developer: 3, Trial: 4, Other: 5,
};

export interface SfOrg {
    username: string;
    alias: string | null;
    type: OrgType;
    isDevHub: boolean;
    isDefault: boolean;
}

export function orgSection(org: SfOrg): string {
    return org.isDefault ? 'Current' : org.type;
}

export function orgLabel(org: SfOrg): string {
    let label = org.alias ? `${org.alias}  (${org.username})` : org.username;
    if (org.isDefault) label += `  - ${org.type.toLowerCase()}`;
    if (org.isDevHub) label += '  - dev hub';
    return label;
}

function typeOf(rows: any[]): OrgType {
    const edition = rows.find(r => typeof r?.orgEdition === 'string' && r.orgEdition)?.orgEdition as string | undefined;
    if (rows.some(r => r?.isScratch === true)) return 'Scratch';
    if (rows.some(r => r?.isSandbox === true)) return 'Sandbox';
    if (rows.some(r => r?.trailExpirationDate)) return 'Trial';
    if (!edition) return 'Other';
    return edition.toLowerCase().startsWith('developer') ? 'Developer' : 'Production';
}

/** Parses `sf org list --json`, merging the repeated rows per username. */
export function parseOrgs(output: string): SfOrg[] {
    const root = parseJsonOutput<any>(output);
    const groups = root?.result;
    if (!groups || typeof groups !== 'object') throw new Error(root?.message ?? 'sf returned no org list');
    const byUser = new Map<string, any[]>();
    for (const rows of Object.values(groups)) {
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
            if (!row || typeof row.username !== 'string' || !row.username) continue;
            if (!byUser.has(row.username)) byUser.set(row.username, []);
            byUser.get(row.username)!.push(row);
        }
    }
    const orgs: SfOrg[] = [];
    for (const [username, rows] of byUser) {
        orgs.push({
            username,
            alias: rows.find(r => typeof r.alias === 'string' && r.alias)?.alias ?? null,
            type: typeOf(rows),
            isDevHub: rows.some(r => r.isDevHub === true),
            isDefault: rows.some(r => r.isDefaultUsername === true),
        });
    }
    return arrangeOrgs(orgs);
}

/** The current org first, then by type, then by name. */
export function arrangeOrgs(orgs: SfOrg[]): SfOrg[] {
    return [...orgs].sort((a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
        (a.alias ?? a.username).toLowerCase().localeCompare((b.alias ?? b.username).toLowerCase()));
}

export class OrgCache {
    orgs: SfOrg[] | null = null;
    loading = false;
}

export class OrgPicker {
    private static cache = new OrgCache();
    private static statusBar?: ActiveOrgStatusBar;

    static attachStatusBar(statusBar: ActiveOrgStatusBar): void {
        this.statusBar = statusBar;
    }

    static clearCache(): void {
        this.cache.orgs = null;
    }

    static cachedOrgType(username: string | null): OrgType | undefined {
        if (!username) return undefined;
        return this.cache.orgs?.find(o => o.username === username)?.type;
    }

    static async open(statusBar?: ActiveOrgStatusBar): Promise<void> {
        if (this.cache.orgs) return this.showPicker(this.cache.orgs);
        return this.loadOrgs(statusBar);
    }

    static async refresh(statusBar?: ActiveOrgStatusBar): Promise<void> {
        this.cache.orgs = null;
        return this.loadOrgs(statusBar);
    }

    private static async loadOrgs(statusBar?: ActiveOrgStatusBar): Promise<void> {
        if (this.cache.loading) return;
        this.cache.loading = true;
        (statusBar ?? this.statusBar)?.setLoadingOrgs(true);
        try {
            const result = await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Loading your Salesforce orgs...', cancellable: true },
                async (_progress, token) => {
                    const output = await commandOutput(['org', 'list', '--json', '--skip-connection-status'], 120_000, undefined, token);
                    if (output.cancelled) return null;
                    if (output.stderr && !output.stdout.includes('{')) throw new Error(output.stderr.trim());
                    return parseOrgs(output.stdout);
                },
            );
            if (result) {
                this.cache.orgs = result;
                await this.showPicker(result);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Could not load orgs: ${(error as Error).message}`);
            await this.enterManually();
        } finally {
            this.cache.loading = false;
            (statusBar ?? this.statusBar)?.setLoadingOrgs(false);
        }
    }

    private static async showPicker(orgs: SfOrg[]): Promise<void> {
        // Mark the current org from the config files, since it may have changed after the list was loaded
        const active = currentOrg()?.username;
        const current = arrangeOrgs(orgs.map(o => ({ ...o, isDefault: o.username === active })));
        type Choice = vscode.QuickPickItem & { kind?: vscode.QuickPickItemKind; action?: 'add' | 'refresh' | 'manual'; org?: SfOrg };
        const choices: Choice[] = [{ label: '+ Add new org...', action: 'add' }];
        let previousSection: string | undefined;
        for (const org of current) {
            const section = orgSection(org);
            if (section !== previousSection) {
                choices.push({ label: section, kind: vscode.QuickPickItemKind.Separator });
                previousSection = section;
            }
            choices.push({ label: orgLabel(org), description: org.type, detail: org.username, org });
        }
        choices.push(
            { label: '', kind: vscode.QuickPickItemKind.Separator },
            { label: 'Refresh list', action: 'refresh' },
            { label: 'Enter alias or username...', action: 'manual' },
        );
        const picker = vscode.window.createQuickPick<Choice>();
        picker.title = 'Switch Org';
        picker.matchOnDescription = true;
        picker.matchOnDetail = true;
        picker.items = choices;
        picker.activeItems = [choices.find(c => c.org) ?? choices[0]];
        const chosen = await new Promise<Choice | undefined>(resolve => {
            picker.onDidAccept(() => { resolve(picker.selectedItems[0]); picker.hide(); });
            picker.onDidHide(() => resolve(undefined));
            picker.show();
        });
        picker.dispose();
        if (!chosen) return;
        if (chosen.org) return this.switchTo(chosen.org.username);
        if (chosen.action === 'add') return this.addOrg();
        if (chosen.action === 'refresh') return this.refresh();
        if (chosen.action === 'manual') return this.enterManually();
    }

    private static async enterManually(): Promise<void> {
        const target = await vscode.window.showInputBox({ title: 'Switch Org', prompt: 'Org alias or username:' });
        if (target?.trim()) return this.switchTo(target.trim());
    }

    /** Logs in through the browser. The new org becomes this project's active org. */
    private static async addOrg(): Promise<void> {
        const alias = await vscode.window.showInputBox({ title: 'Add New Org', prompt: 'Alias for this org:' });
        if (!alias?.trim()) return;
        const sandbox = await vscode.window.showQuickPick(['Yes', 'No'], { title: 'Add New Org', placeHolder: 'Is this a sandbox?' });
        if (!sandbox) return;
        const args = ['org', 'login', 'web', '--alias', alias.trim(), '--set-default'];
        if (sandbox === 'Yes') args.push('--instance-url', 'https://test.salesforce.com');
        await run('SF: Add Org', args, `${alias.trim()}, log in with your browser`, {
            onDone: () => { this.cache.orgs = null; },
        });
    }

    private static async switchTo(target: string): Promise<void> {
        await run('SF: Switch Org', ['config', 'set', 'target-org', target], target);
    }
}
