// Port of SfNew.kt: SF: New components generated with `sf template generate`.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { readJson, relativeToRoot, workspaceRoot } from '../util';
import { run } from './runner';
import { pickTriggerObject, TriggerObjects } from './triggerObjects';

export type NewComponentKind = 'APEX_CLASS' | 'APEX_TEST' | 'TRIGGER' | 'LWC' | 'AURA' | 'PAGE' | 'VF_COMPONENT';

export interface NewComponentSpec {
    kind: NewComponentKind;
    title: string;
    folder: string;
    command: string[];
    extension: string;
    templates: Record<string, string>;
}

export const NEW_COMPONENTS: Record<NewComponentKind, NewComponentSpec> = {
    APEX_CLASS: {
        kind: 'APEX_CLASS', title: 'Apex Class', folder: 'classes',
        command: ['apex', 'class'], extension: 'cls',
        templates: {
            'Empty class': 'DefaultApexClass', Batchable: 'Batchable', Queueable: 'Queueable',
            Exception: 'ApexException', 'Inbound email service': 'InboundEmailService',
        },
    },
    APEX_TEST: {
        kind: 'APEX_TEST', title: 'Apex Test Class', folder: 'classes',
        command: ['apex', 'class'], extension: 'cls',
        templates: { 'Unit test': 'ApexUnitTest', 'Basic unit test': 'BasicUnitTest' },
    },
    TRIGGER: { kind: 'TRIGGER', title: 'Apex Trigger', folder: 'triggers', command: ['apex', 'trigger'], extension: 'trigger', templates: {} },
    LWC: { kind: 'LWC', title: 'Lightning Web Component', folder: 'lwc', command: ['lightning', 'component', '--type', 'lwc'], extension: 'js', templates: {} },
    AURA: { kind: 'AURA', title: 'Aura Component', folder: 'aura', command: ['lightning', 'component', '--type', 'aura'], extension: 'cmp', templates: {} },
    PAGE: { kind: 'PAGE', title: 'Visualforce Page', folder: 'pages', command: ['visualforce', 'page'], extension: 'page', templates: {} },
    VF_COMPONENT: { kind: 'VF_COMPONENT', title: 'Visualforce Component', folder: 'components', command: ['visualforce', 'component'], extension: 'component', templates: {} },
};

function isBundle(spec: NewComponentSpec): boolean {
    return spec.kind === 'LWC' || spec.kind === 'AURA';
}

export function mainFile(spec: NewComponentSpec, name: string): string {
    return isBundle(spec) ? `${name}/${name}.${spec.extension}` : `${name}.${spec.extension}`;
}

export function argumentsFor(spec: NewComponentSpec, name: string, outputDir: string,
                             template?: string | null, sObject?: string | null): string[] {
    return [
        'template', 'generate', ...spec.command, '--name', name, '--output-dir', outputDir,
        ...(template ? ['--template', template] : []),
        ...(sObject ? ['--sobject', sObject] : []),
        ...(spec.kind === 'PAGE' || spec.kind === 'VF_COMPONENT' ? ['--label', name] : []),
    ];
}

export function problemWith(spec: NewComponentSpec, name: string): string | null {
    if (!name) return 'Enter a name';
    if (!/^[A-Za-z]\w*$/.test(name)) return 'Use only letters, numbers and underscores, starting with a letter';
    if (name.endsWith('_') || name.includes('__')) return 'The name cannot end with an underscore or have two in a row';
    if (name.length > 40) return 'The name can have at most 40 characters';
    if (spec.kind === 'LWC' && !/^[a-z]/.test(name)) return 'The name must start with a lowercase letter';
    return null;
}

/** The package folders in sfdx-project.json, with the default one first. */
export function packageDirs(root: string): string[] {
    const packages = readJson(path.join(root, 'sfdx-project.json'))?.packageDirectories;
    if (!Array.isArray(packages)) return [];
    return packages
        .filter(p => typeof p?.path === 'string')
        .sort((a, b) => Number(b.default === true) - Number(a.default === true))
        .map(p => (p.path as string).replace(/^\.\//, '').replace(/^\/+|\/+$/g, ''));
}

/** The folder to create it in: the one selected or nearest to the selection, or else the default package. */
export function targetFolder(spec: NewComponentSpec, root: string, selected?: string | null): string {
    let start: string | undefined;
    if (selected) {
        let dir: string;
        try { dir = fs.statSync(selected).isDirectory() ? selected : path.dirname(selected); }
        catch { dir = path.dirname(selected); }
        const rel = relativeToRoot(root, dir);
        if (!rel.startsWith('..') && !path.isAbsolute(rel)) start = dir;
    }
    let dir = start;
    while (dir && dir !== root) {
        if (path.basename(dir) === spec.folder) {
            return relativeToRoot(root, isBundle(spec) ? dir : start!);
        }
        const child = path.join(dir, spec.folder);
        if (fs.existsSync(child) && fs.statSync(child).isDirectory()) return relativeToRoot(root, child);
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    const packages = packageDirs(root);
    const rel = start ? relativeToRoot(root, start) : undefined;
    const inPackage = rel && packages.find(p => rel === p || rel.startsWith(p + '/'));
    const home = inPackage ?? packages[0] ?? 'force-app';
    const standard = path.join(home, spec.folder);
    return fs.existsSync(path.join(root, standard)) ? standard.split(path.sep).join('/')
        : path.join(home, 'main', 'default', spec.folder).split(path.sep).join('/');
}

export class NewComponentCreator {
    constructor(private readonly triggerObjects: TriggerObjects) {}

    async create(kind: NewComponentKind, selected?: string): Promise<void> {
        const root = workspaceRoot();
        if (!root) { vscode.window.showErrorMessage('Open a Salesforce project folder first.'); return; }
        const spec = NEW_COMPONENTS[kind];
        const folder = targetFolder(spec, root, selected);
        const name = await vscode.window.showInputBox({
            title: `New ${spec.title}`,
            prompt: `Name, created in ${folder}`,
            validateInput: value => {
                const trimmed = value.trim();
                return problemWith(spec, trimmed)
                    ?? (fs.existsSync(path.join(root, folder, mainFile(spec, trimmed)))
                        ? `${trimmed} already exists in ${folder}` : null)
                    ?? undefined;
            },
        });
        if (!name?.trim()) return;
        const cleanName = name.trim();

        let template: string | null = null;
        const templates = Object.keys(spec.templates);
        if (templates.length > 0) {
            const chosen = await vscode.window.showQuickPick(templates, { title: `New ${spec.title}`, placeHolder: 'Template' });
            if (!chosen) return;
            template = spec.templates[chosen];
        }

        let sObject: string | null = null;
        if (spec.kind === 'TRIGGER') {
            const chosen = await pickTriggerObject(this.triggerObjects);
            if (!chosen || !/^[A-Za-z]\w*$/.test(chosen)) { vscode.window.showErrorMessage('Choose an object for the trigger.'); return; }
            sObject = chosen;
        }

        const created = path.join(root, folder, mainFile(spec, cleanName));
        await run('SF: New ' + spec.title,
            argumentsFor(spec, cleanName, folder, template, sObject), cleanName, {
                onDone: () => {
                    if (!fs.existsSync(created)) return;
                    void vscode.workspace.openTextDocument(vscode.Uri.file(created))
                        .then(doc => vscode.window.showTextDocument(doc, { preview: false }));
                },
            });
    }
}
