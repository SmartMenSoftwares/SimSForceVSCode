// Port of TriggerObjects.kt: trigger object loading, parsing, search and the object picker field.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { walkFiles, workspaceRoot } from '../util';
import { currentOrg } from './activeOrg';
import { commandOutput, parseJsonOutput } from './runner';

export interface TriggerObject { name: string; label: string }

const COMMON = [
    'Account', 'Asset', 'Campaign', 'Case', 'Contact', 'Contract', 'Event', 'Lead', 'Opportunity',
    'OpportunityLineItem', 'Order', 'OrderItem', 'Product2', 'Quote', 'Task', 'User',
];

export class TriggerObjects {
    private readonly byOrg = new Map<string, TriggerObject[]>();

    cached(orgName: string): TriggerObject[] | undefined {
        return this.byOrg.get(orgName);
    }

    /** Objects to show while the org's own list is loading: common ones, and custom ones in the project. */
    known(): TriggerObject[] {
        const root = workspaceRoot();
        const custom = root ? walkFiles(root)
            .filter(f => f.endsWith('.object-meta.xml') && !f.endsWith('__mdt.object-meta.xml'))
            .map(f => path.basename(f, '.object-meta.xml')) : [];
        return [...new Set([...COMMON, ...custom])].map(name => ({ name, label: '' }));
    }

    /** Runs `sf`, so call from a background task. */
    async load(orgUsername: string): Promise<TriggerObject[]> {
        const file = path.join(os.tmpdir(), `trigger-objects-${Date.now()}-${Math.random().toString(36).slice(2)}.soql`);
        fs.writeFileSync(file, 'SELECT QualifiedApiName, Label FROM EntityDefinition WHERE IsApexTriggerable = true', 'utf8');
        try {
            const output = await commandOutput(
                ['data', 'query', '--file', file, '--target-org', orgUsername, '--json'], 120_000);
            const objects = parseTriggerObjects(output.stdout);
            this.byOrg.set(orgUsername, objects);
            return objects;
        } finally {
            try { fs.unlinkSync(file); } catch { /* ignore */ }
        }
    }

    static parse(output: string): TriggerObject[] {
        const root = parseJsonOutput<any>(output);
        const records = root?.result?.records;
        if (!Array.isArray(records)) throw new Error(root?.message ?? 'sf returned no objects');
        return records
            .filter(r => typeof r?.QualifiedApiName === 'string')
            .map(r => ({ name: r.QualifiedApiName, label: typeof r.Label === 'string' ? r.Label : '' }));
    }

    /** Objects whose name or label contains every word of [query]; names that start with it come first. */
    static search(objects: TriggerObject[], query: string): TriggerObject[] {
        const q = query.trim().toLowerCase();
        const words = q.split(/\s+/).filter(Boolean);
        return objects
            .filter(item => words.every(w => item.name.toLowerCase().includes(w) || item.label.toLowerCase().includes(w)))
            .sort((a, b) =>
                Number(a.name.toLowerCase() !== q) - Number(b.name.toLowerCase() !== q) ||
                Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) ||
                Number(a.name.endsWith('ChangeEvent')) - Number(b.name.endsWith('ChangeEvent')) ||
                a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    }
}

/** The searchable object picker used in the New Apex Trigger dialog. */
export async function pickTriggerObject(service: TriggerObjects): Promise<string | undefined> {
    const org = currentOrg();
    const username = org?.username ?? '';
    let objects = (username ? service.cached(username) : undefined) ?? service.known();

    const picker = vscode.window.createQuickPick<vscode.QuickPickItem>();
    picker.title = 'Apex Trigger Object';
    picker.placeholder = 'Search objects or type an API name';
    const update = (): void => {
        const found = TriggerObjects.search(objects, picker.value);
        picker.items = found.length > 0
            ? found.map(o => ({ label: o.name, description: o.label && o.label !== o.name ? o.label : undefined }))
            : [{ label: picker.value.trim() || 'No match', description: 'Press Enter to use this name' }];
    };
    update();
    picker.onDidChangeValue(update);
    let closed = false;
    if (username && !service.cached(username)) {
        picker.busy = true;
        picker.title = `Apex Trigger Object — loading org objects (${org?.alias ?? username})`;
        void service.load(username).then(loaded => {
            if (closed) return;
            objects = loaded;
            picker.busy = false;
            picker.title = 'Apex Trigger Object';
            update();
        }).catch(() => {
            if (closed) return;
            picker.busy = false;
            picker.title = 'Apex Trigger Object';
        });
    }
    const chosen = await new Promise<string | undefined>(resolve => {
        picker.onDidAccept(() => {
            const selected = picker.selectedItems[0]?.label ?? picker.value.trim();
            resolve(selected && selected !== 'No match' ? selected : undefined);
            picker.hide();
        });
        picker.onDidHide(() => { closed = true; resolve(undefined); });
        picker.show();
    });
    picker.dispose();
    return chosen;
}

export { parseTriggerObjects as parse };
function parseTriggerObjects(output: string): TriggerObject[] {
    return TriggerObjects.parse(output);
}
