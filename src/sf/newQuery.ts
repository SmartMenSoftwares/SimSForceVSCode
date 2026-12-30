// Port of SfNewQuery.kt: SF: New > SOQL Query (the CLI has no template, so the extension writes the file).
import * as vscode from 'vscode';
import { workspaceRoot } from '../util';
import { SoqlScripts } from './scripts';

export const SOQL_TEMPLATE = 'SELECT Id, Name\nFROM Account\nLIMIT 10\n';

export async function createNewQuery(): Promise<void> {
    const root = workspaceRoot();
    if (!root) { vscode.window.showErrorMessage('Open a Salesforce project folder first.'); return; }
    const name = await vscode.window.showInputBox({
        title: 'New SOQL Query',
        prompt: `Name, saved in ${SoqlScripts.folder}:`,
        validateInput: value => SoqlScripts.newFileProblem(root, value) ?? undefined,
    });
    if (!name?.trim()) return;
    try {
        const file = SoqlScripts.save(root, name, SOQL_TEMPLATE);
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
        await vscode.window.showTextDocument(doc, { preview: false });
    } catch (error) {
        vscode.window.showErrorMessage(`Could not create ${name}: ${(error as Error).message}`);
    }
}
