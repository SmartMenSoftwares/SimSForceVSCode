// Port of SfTools.kt (Sf, SfConsole) and SfNotifications.kt
import * as cp from 'child_process';
import * as vscode from 'vscode';
import { durationLabel, namesLabel, workspaceRoot } from '../util';

export const OUTPUT_NAME = 'Salesforce';

let outputChannel: vscode.OutputChannel | undefined;

export function output(): vscode.OutputChannel {
    if (!outputChannel) outputChannel = vscode.window.createOutputChannel(OUTPUT_NAME);
    return outputChannel;
}

export function sfExecutable(): string {
    const configured = vscode.workspace.getConfiguration('simsforce').get<string>('sfCommand', 'sf');
    return process.platform === 'win32' && configured === 'sf' ? 'sf.cmd' : configured;
}

/** On Windows, sf is sf.cmd, so run it through cmd.exe /c. */
export function commandLine(args: string[]): { command: string; args: string[] } {
    if (process.platform === 'win32') {
        return { command: 'cmd.exe', args: ['/c', sfExecutable(), ...args] };
    }
    return { command: sfExecutable(), args };
}

export interface RunOptions {
    workDir?: string;
    onDone?: () => void;
    /** Skip showing the output channel and final notification (used for background JSON commands). */
    quiet?: boolean;
}

export interface RunResult {
    exitCode: number;
    stdout: string;
    stderr: string;
    cancelled: boolean;
}

function spawnSf(args: string[], workDir?: string): cp.ChildProcess {
    const line = commandLine(args);
    const cwd = workDir ?? workspaceRoot();
    const child = cp.spawn(line.command, line.args, {
        cwd: cwd && cwd.length > 0 ? cwd : undefined,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    return child;
}

/** Streams stdout/stderr to the console, *always* calls onDone, and shows running/completed/failed notifications. */
export async function run(title: string, args: string[], detail = '', options: RunOptions = {}): Promise<RunResult> {
    const started = Date.now();
    const shown = `sf ${args.join(' ')}`;
    const about = detail ? `: ${detail}` : '';
    let cancelled = false;
    let child: cp.ChildProcess | undefined;

    const execute = async (progress: vscode.Progress<{ message?: string }>, token: vscode.CancellationToken): Promise<RunResult> => {
        if (!options.quiet) {
            output().show(true);
            output().clear();
            output().appendLine(`> ${shown}\n`);
        }
        return await new Promise<RunResult>(resolve => {
            let stdout = '';
            let stderr = '';
            let finished = false;
            const finish = (exitCode: number): void => {
                if (finished) return;
                finished = true;
                resolve({ exitCode, stdout, stderr, cancelled });
            };
            try {
                child = spawnSf(args, options.workDir);
            } catch (error) {
                if (!options.quiet) vscode.window.showErrorMessage(`Could not run sf: ${(error as Error).message}`, title);
                finish(-1);
                return;
            }
            token.onCancellationRequested(() => {
                cancelled = true;
                try { child?.kill(); } catch { /* already gone */ }
            });
            child.stdout?.on('data', (chunk: Buffer) => {
                const text = chunk.toString('utf8');
                stdout += text;
                if (!options.quiet) output().append(text);
            });
            child.stderr?.on('data', (chunk: Buffer) => {
                const text = chunk.toString('utf8');
                stderr += text;
                if (!options.quiet) output().append(text);
            });
            child.on('error', error => {
                if (!options.quiet) output().appendLine(String(error));
                finish(-1);
            });
            child.on('close', code => finish(code ?? -1));
        });
    };

    let result: RunResult;
    if (options.quiet) {
        result = await execute({ report: () => {} }, new vscode.CancellationTokenSource().token);
    } else {
        result = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `${title}: Running${about}...`, cancellable: true },
            execute,
        );
    }

    try { options.onDone?.(); } catch { /* onDone is best-effort */ }

    if (!options.quiet) {
        const showOutput = 'Show Output';
        if (cancelled) {
            vscode.window.showWarningMessage(
                `${title}: Cancelled. If the org had already started on it, it may still finish there.`,
                showOutput,
            ).then(choice => { if (choice === showOutput) output().show(true); });
        } else if (result.exitCode === 0) {
            vscode.window.showInformationMessage(`${title}: Completed in ${durationLabel(started)}${about}`, showOutput)
                .then(choice => { if (choice === showOutput) output().show(true); });
        } else {
            vscode.window.showErrorMessage(`${title}: Failed${about}`, showOutput)
                .then(choice => { if (choice === showOutput) output().show(true); });
        }
    }
    return result;
}

/** Runs `sf` in the background and returns its output (JSON commands), without touching the console. */
export function commandOutput(args: string[], timeoutMs = 120_000, workDir?: string, token?: vscode.CancellationToken): Promise<{ stdout: string; stderr: string; cancelled: boolean }> {
    return new Promise(resolve => {
        let child: cp.ChildProcess;
        try { child = spawnSf(args, workDir); }
        catch (error) { resolve({ stdout: '', stderr: (error as Error).message, cancelled: false }); return; }
        let stdout = '';
        let stderr = '';
        let done = false;
        const timer = setTimeout(() => {
            if (done) return;
            done = true;
            try { child.kill(); } catch { /* ignore */ }
            resolve({ stdout, stderr: stderr || `sf ${args.slice(0, 3).join(' ')} timed out`, cancelled: false });
        }, timeoutMs);
        const cancelListener = token?.onCancellationRequested(() => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try { child.kill(); } catch { /* ignore */ }
            resolve({ stdout, stderr, cancelled: true });
        });
        child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
        child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
        child.on('error', error => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            cancelListener?.dispose();
            resolve({ stdout, stderr: error.message, cancelled: false });
        });
        child.on('close', () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            cancelListener?.dispose();
            resolve({ stdout, stderr, cancelled: false });
        });
    });
}

/** Parse the JSON object at the start of `sf ... --json` output, skipping warnings before it. */
export function parseJsonOutput<T = any>(output: string): T {
    const start = output.indexOf('{');
    if (start < 0) throw new Error('sf returned no JSON');
    try {
        return JSON.parse(output.substring(start)) as T;
    } catch {
        throw new Error(output.trim() || 'sf returned invalid JSON');
    }
}

export function names(files: string[]): string {
    return namesLabel(files);
}

export { namesLabel };
