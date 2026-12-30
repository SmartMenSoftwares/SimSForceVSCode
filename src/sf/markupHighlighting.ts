// Port of SalesforceExpressionAnnotator, GithubExpressionAnnotator and the Salesforce markup / GitHub workflow helpers.
import * as vscode from 'vscode';
import { SALESFORCE_MARKUP_EXTENSIONS } from '../lwc/completion';

export const MARKUP_TOKEN_TYPES = [
    'sfExpressionDelimiter', 'sfExpressionString', 'sfExpressionNumber',
    'sfExpressionFunction', 'sfExpressionField', 'ghExpressionDelimiter', 'ghExpressionField',
];

const EXPRESSION = /\{[!#][^{}]*\}/g;
const PART = /'[^']*'|"[^"]*"|([A-Za-z_]\w*)(?=\s*\()|[$\w]+/g;
const LITERALS = new Set(['true', 'false', 'null']);
const GH_EXPRESSION = /\$\{\{[\s\S]*?\}\}/g;

export function isSalesforceMarkupFile(file: string): boolean {
    return SALESFORCE_MARKUP_EXTENSIONS.has(file.split('.').pop()?.toLowerCase() ?? '');
}

export function isGithubWorkflow(file: string): boolean {
    const normalized = file.split('\\').join('/');
    return normalized.includes('/.github/') && ['yml', 'yaml'].includes(normalized.split('.').pop()?.toLowerCase() ?? '');
}

export class SalesforceMarkupSemanticTokensProvider implements vscode.DocumentSemanticTokensProvider {
    provideDocumentSemanticTokens(document: vscode.TextDocument): vscode.SemanticTokens {
        const builder = new vscode.SemanticTokensBuilder();
        const file = document.uri.fsPath;
        const text = document.getText();
        const tokens: { pos: vscode.Position; length: number; type: number }[] = [];
        const push = (offset: number, length: number, type: string): void => {
            if (length <= 0) return;
            tokens.push({ pos: document.positionAt(offset), length, type: MARKUP_TOKEN_TYPES.indexOf(type) });
        };

        if (isSalesforceMarkupFile(file)) {
            EXPRESSION.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = EXPRESSION.exec(text)) !== null) {
                const start = match.index;
                const end = start + match[0].length;
                const before = text.lastIndexOf('<!--', start);
                if (before >= 0 && text.indexOf('-->', before) > start) continue;
                push(start, 2, 'sfExpressionDelimiter');
                push(end - 1, 1, 'sfExpressionDelimiter');
                const innerStart = start + 2;
                const inner = text.substring(innerStart, end - 1);
                PART.lastIndex = 0;
                let part: RegExpExecArray | null;
                while ((part = PART.exec(inner)) !== null) {
                    const value = part[0];
                    const type = value[0] === "'" || value[0] === '"' ? 'sfExpressionString'
                        : /\d/.test(value[0]) ? 'sfExpressionNumber'
                        : LITERALS.has(value.toLowerCase()) ? 'sfExpressionDelimiter'
                        : part[1] ? 'sfExpressionFunction' : 'sfExpressionField';
                    push(innerStart + part.index, value.length, type);
                }
            }
        }

        if (isGithubWorkflow(file)) {
            GH_EXPRESSION.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = GH_EXPRESSION.exec(text)) !== null) {
                const start = match.index;
                const end = start + match[0].length;
                push(start, 3, 'ghExpressionDelimiter');
                if (end - start > 5) push(start + 3, end - start - 5, 'ghExpressionField');
                push(end - 2, 2, 'ghExpressionDelimiter');
            }
        }

        tokens.sort((a, b) => a.pos.line - b.pos.line || a.pos.character - b.pos.character);
        for (const token of tokens) builder.push(token.pos.line, token.pos.character, token.length, token.type, 0);
        return builder.build();
    }
}
