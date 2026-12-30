// Port of SfNewProject.kt: SF: New > Salesforce Project.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { run } from './runner';

export const PROJECT_FILE = 'sfdx-project.json';
export const PROJECT_TEMPLATES: Record<string, string> = {
    Standard: 'standard', Empty: 'empty', Analytics: 'analytics', Agent: 'agent',
};

export function nameProblem(name: string): string | null {
    if (!name) return 'Enter a name';
    if (!/^[A-Za-z0-9][\w-]*$/.test(name)) return 'Use only letters, numbers, dashes and underscores';
    return null;
}

export function locationProblem(location: string, name: string): string | null {
    if (!location.trim() || !path.isAbsolute(location)) return 'Choose an existing folder';
    let resolved: string;
    try { resolved = path.resolve(location); } catch { return 'This is not a valid folder'; }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return 'Choose an existing folder';
    // The CLI looks upward for the project file, so projects inside each other get mixed up
    let dir: string | undefined = resolved;
    while (dir) {
        if (fs.existsSync(path.join(dir, PROJECT_FILE))) {
            return `Choose a folder outside the Salesforce project ${path.basename(dir)}`;
        }
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    if (fs.existsSync(path.join(resolved, name))) return `${name} already exists in this folder`;
    return null;
}

export async function createNewProject(): Promise<void> {
    const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const defaultLocation = workspace ? path.dirname(workspace) : undefined;
    const name = await vscode.window.showInputBox({
        title: 'New Salesforce Project',
        prompt: 'Project name:',
        validateInput: value => nameProblem(value.trim()) ?? undefined,
    });
    if (!name?.trim()) return;
    const cleanName = name.trim();

    const location = await vscode.window.showInputBox({
        title: 'New Salesforce Project',
        prompt: 'Parent folder:',
        value: defaultLocation ?? '',
        validateInput: value => locationProblem(value.trim(), cleanName) ?? undefined,
    });
    if (!location?.trim()) return;
    const cleanLocation = location.trim();

    const templateLabel = await vscode.window.showQuickPick(Object.keys(PROJECT_TEMPLATES), {
        title: 'New Salesforce Project', placeHolder: 'Template',
    });
    if (!templateLabel) return;
    const manifest = await vscode.window.showQuickPick(['Yes', 'No'], {
        title: 'New Salesforce Project', placeHolder: 'Add manifest/package.xml?',
    });
    if (!manifest) return;

    const args = [
        'template', 'generate', 'project', '--name', cleanName,
        '--template', PROJECT_TEMPLATES[templateLabel],
        ...(manifest === 'Yes' ? ['--manifest'] : []),
    ];
    const created = path.join(cleanLocation, cleanName);
    await run('SF: New Project', args, cleanName, { workDir: cleanLocation });
    if (!fs.existsSync(path.join(created, PROJECT_FILE))) return;
    const answer = await vscode.window.showInformationMessage(`Created ${cleanName}. Open it in this window or a new window?`,
        'This Window', 'New Window');
    if (answer) {
        await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(created), answer === 'New Window');
    }
}
