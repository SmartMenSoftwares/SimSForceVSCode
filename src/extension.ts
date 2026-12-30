import * as path from 'path';
import * as vscode from 'vscode';
import { ApexCompletionProvider } from './apex/completion';
import { APEX_TOKEN_MODIFIERS, APEX_TOKEN_TYPES, ApexSemanticTokensProvider } from './apex/highlighting';
import { ApexResolver } from './apex/resolver';
import { MarkupCompletionProvider } from './lwc/completion';
import { LwcImportDefinitionProvider, LwcTemplateDefinitionProvider } from './lwc/navigation';
import { deleteSource, deploy, diffWithOrg, executeFile, retrieve, runTest } from './sf/actions';
import { ActiveOrgStatusBar, openOrg } from './sf/activeOrg';
import { MARKUP_TOKEN_TYPES, SalesforceMarkupSemanticTokensProvider } from './sf/markupHighlighting';
import { NEW_COMPONENTS, NewComponentCreator, NewComponentKind } from './sf/newComponent';
import { createNewProject } from './sf/newProject';
import { createNewQuery } from './sf/newQuery';
import { OrgPicker } from './sf/orgPicker';
import { output } from './sf/runner';
import { AnonymousApex, openExecuteAnonymous } from './sf/scripts';
import { TriggerObjects } from './sf/triggerObjects';
import { selectedFiles } from './util';

type NewAction = NewComponentKind | 'QUERY' | 'ANONYMOUS' | 'PROJECT';
interface MenuItem extends vscode.QuickPickItem { action: NewAction }

const NEW_MENU: MenuItem[] = [
    { label: 'Apex Class...', description: 'SF: New', action: 'APEX_CLASS' },
    { label: 'Apex Test Class...', description: 'SF: New', action: 'APEX_TEST' },
    { label: 'Apex Trigger...', description: 'SF: New', action: 'TRIGGER' },
    { label: 'Lightning Web Component...', description: 'SF: New', action: 'LWC' },
    { label: 'Aura Component...', description: 'SF: New', action: 'AURA' },
    { label: 'Visualforce Page...', description: 'SF: New', action: 'PAGE' },
    { label: 'Visualforce Component...', description: 'SF: New', action: 'VF_COMPONENT' },
    { label: 'SOQL Query...', description: 'scripts/soql', action: 'QUERY' },
    { label: 'Execute Anonymous...', description: 'Run Apex in the active org', action: 'ANONYMOUS' },
    { label: 'Salesforce Project...', description: 'Create a new project', action: 'PROJECT' },
];

export function activate(context: vscode.ExtensionContext): void {
    const resolver = new ApexResolver(context.extensionPath);
    const triggerObjects = new TriggerObjects();
    const anonymous = new AnonymousApex(context.workspaceState);
    const creator = new NewComponentCreator(triggerObjects);

    const statusBar = new ActiveOrgStatusBar();
    OrgPicker.attachStatusBar(statusBar);
    context.subscriptions.push(statusBar);

    const showNewMenu = async (...args: any[]): Promise<void> => {
        const selected = selectedFiles(args)[0];
        const choice = await vscode.window.showQuickPick(NEW_MENU, {
            title: 'SF: New',
            placeHolder: selected ? `Create in ${path.basename(selected)}` : 'What would you like to create?',
        });
        if (!choice) return;
        switch (choice.action) {
            case 'QUERY': return createNewQuery();
            case 'ANONYMOUS': return openExecuteAnonymous(context, anonymous);
            case 'PROJECT': return createNewProject();
            default: return creator.create(choice.action, selected);
        }
    };

    const command = (id: string, fn: (...args: any[]) => any): void => {
        context.subscriptions.push(vscode.commands.registerCommand(id, fn));
    };

    command('simsforce.newMenu', showNewMenu);
    const newCommands: [string, NewComponentKind][] = [
        ['simsforce.newApexClass', 'APEX_CLASS'],
        ['simsforce.newApexTest', 'APEX_TEST'],
        ['simsforce.newTrigger', 'TRIGGER'],
        ['simsforce.newLwc', 'LWC'],
        ['simsforce.newAura', 'AURA'],
        ['simsforce.newPage', 'PAGE'],
        ['simsforce.newVfComponent', 'VF_COMPONENT'],
    ];
    for (const [id, kind] of newCommands) {
        command(id, (...args: any[]) => creator.create(kind, selectedFiles(args)[0]));
    }

    command('simsforce.newQuery', createNewQuery);
    command('simsforce.executeAnonymous', () => openExecuteAnonymous(context, anonymous));
    command('simsforce.newProject', createNewProject);

    command('simsforce.execute', (...args: any[]) => {
        const file = selectedFiles(args)[0];
        if (file) return executeFile(file, (code, org) => anonymous.executed(code, org));
        return undefined;
    });
    command('simsforce.deploy', (...args: any[]) => deploy(selectedFiles(args)));
    command('simsforce.retrieve', (...args: any[]) => retrieve(selectedFiles(args)));
    command('simsforce.diff', (...args: any[]) => diffWithOrg(selectedFiles(args)));
    command('simsforce.runTest', (...args: any[]) => runTest(selectedFiles(args)));
    command('simsforce.deleteSource', (...args: any[]) => deleteSource(selectedFiles(args)));
    command('simsforce.openOrg', (...args: any[]) => openOrg(selectedFiles(args)));
    command('simsforce.switchOrg', () => OrgPicker.open(statusBar));
    command('simsforce.refreshOrgs', () => OrgPicker.refresh(statusBar));
    command('simsforce.showOutput', () => output().show(true));

    // Apex / SOQL semantic tokens, completion and Go to Declaration
    const apexLegend = new vscode.SemanticTokensLegend(APEX_TOKEN_TYPES, APEX_TOKEN_MODIFIERS);
    context.subscriptions.push(
        vscode.languages.registerDocumentSemanticTokensProvider(
            ['apex', 'soql'], new ApexSemanticTokensProvider(resolver), apexLegend),
        vscode.languages.registerCompletionItemProvider(
            ['apex', 'soql'], new ApexCompletionProvider(resolver), '.', '@'),
        vscode.languages.registerDefinitionProvider(['apex', 'soql'], {
            provideDefinition(document, position) {
                const found = resolver.resolve(document.uri.fsPath, document.offsetAt(position));
                return found.map(t => new vscode.Location(
                    vscode.Uri.file(t.file), new vscode.Position(0, t.offset)));
            },
        }),
    );

    // LWC and Salesforce markup (registered before the built-in handlers)
    context.subscriptions.push(
        vscode.languages.registerDefinitionProvider({ language: 'html' }, new LwcTemplateDefinitionProvider()),
        vscode.languages.registerDefinitionProvider(
            [{ language: 'javascript' }, { language: 'typescript' }], new LwcImportDefinitionProvider(resolver)),
        vscode.languages.registerCompletionItemProvider({ language: 'html' }, new MarkupCompletionProvider(), '"', "'", '<', ' '),
    );

    const markupLegend = new vscode.SemanticTokensLegend(MARKUP_TOKEN_TYPES, []);
    context.subscriptions.push(
        vscode.languages.registerDocumentSemanticTokensProvider(
            [{ language: 'html' }, { language: 'yaml' }],
            new SalesforceMarkupSemanticTokensProvider(), markupLegend),
    );

    const invalidate = (): void => resolver.clearCache();
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(invalidate),
        vscode.workspace.onDidCreateFiles(invalidate),
        vscode.workspace.onDidDeleteFiles(invalidate),
        vscode.workspace.onDidChangeWorkspaceFolders(invalidate),
    );
}

export function deactivate(): void {}
