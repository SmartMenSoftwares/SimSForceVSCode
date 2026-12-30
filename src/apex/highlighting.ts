// Port of ApexContextAnnotator.kt and ApexSyntaxHighlighter.kt as VS Code semantic tokens.
import * as vscode from 'vscode';
import { ApexWords, LexToken } from './lexer';
import { ApexOutline } from './outline';
import { ApexResolver } from './resolver';

export const APEX_TOKEN_TYPES = [
    'apexKeyword', 'apexControl', 'apexType', 'apexCollection', 'apexDml', 'apexSoql',
    'apexPlatform', 'apexAnnotation', 'apexLiteral', 'apexConstant', 'apexCustomObject',
    'apexField', 'apexQueryField', 'apexMethodCall', 'apexClassName', 'apexIdentifier',
    'apexString', 'apexNumber', 'apexLineComment', 'apexBlockComment', 'apexOperator',
];

export const APEX_TOKEN_MODIFIERS: string[] = [];

const NAMES = new Set(['IDENTIFIER', 'CLASS_NAME']);
const FIELD_NAMES = new Set([...NAMES, 'CUSTOM_FIELD', 'TYPE', 'PLATFORM', 'COLLECTION']);

function tokenTypeOf(t: LexToken): string | null {
    switch (t.type) {
        case 'KEYWORD': return 'apexKeyword';
        case 'CONTROL': return 'apexControl';
        case 'TYPE': return 'apexType';
        case 'COLLECTION': return 'apexCollection';
        case 'DML': return 'apexDml';
        case 'SOQL': return 'apexSoql';
        case 'PLATFORM': return 'apexPlatform';
        case 'ANNOTATION': return 'apexAnnotation';
        case 'LITERAL': return 'apexLiteral';
        case 'CONSTANT': return 'apexConstant';
        case 'CUSTOM_FIELD': return 'apexCustomObject';
        case 'CLASS_NAME': return 'apexClassName';
        case 'IDENTIFIER': return 'apexIdentifier';
        case 'STRING': return 'apexString';
        case 'NUMBER': return 'apexNumber';
        case 'LINE_COMMENT': return 'apexLineComment';
        case 'BLOCK_COMMENT': return 'apexBlockComment';
        case 'OPERATOR': return 'apexOperator';
        default: return null;
    }
}

function isField(outline: ApexOutline, index: number, start: number): boolean {
    const token = outline.tokens[index];
    if (!FIELD_NAMES.has(token.type) && token.type !== 'SOQL') return false;
    const next = outline.tokens[index + 1];
    if (!next) return true;
    const beforeChain = outline.text(start - 1)?.toLowerCase();
    const isType = beforeChain === 'new' || beforeChain === 'extends' || beforeChain === 'implements'
        || NAMES.has(next.type) || next.type === 'CONSTANT'
        || (['<', '>'].includes(next.text) && outline.partnerOf(index + 1) >= 0)
        || (next.text === ',' && outline.text(outline.bracketAround(index + 1)) === '<')
        || (next.text === '[' && outline.text(index + 2) === ']')
        || (next.text === '.' && ['CLASS_NAME', 'PLATFORM'].includes(outline.tokens[start].type)
            && token.type !== 'CUSTOM_FIELD');
    return !isType;
}

function isNamedArgument(outline: ApexOutline, index: number): boolean {
    if (outline.text(index + 1) !== '=' || outline.text(index + 2) === '=') return false;
    const open = outline.bracketAround(index);
    return outline.text(open) === '('
        && outline.text(outline.startOfChain(open - 1) - 1)?.toLowerCase() === 'new';
}

/** Context-dependent color for a word, or null to keep the lexer's color. */
function colorOf(outline: ApexOutline, index: number): string | null {
    const token = outline.tokens[index];
    if (!token || !isWord(token.type)) return null;
    const start = outline.startOfChain(index);
    const afterDot = outline.text(index - 1) === '.';
    const inQuery = outline.inQuery(index) && outline.text(start - 1) !== ':';

    if (outline.text(index + 1) === '(') {
        const isMethod = (afterDot || NAMES.has(token.type))
            && outline.text(start - 1)?.toLowerCase() !== 'new';
        return isMethod ? 'apexMethodCall' : null;
    }
    if (inQuery) {
        const lower = token.text.toLowerCase();
        if (!afterDot && ApexWords.QUERY_ONLY.has(lower)) return 'apexSoql';
        if (!afterDot && ApexWords.QUERY_MODES.has(lower)) return 'apexKeyword';
        if (!FIELD_NAMES.has(token.type)) return null;
        return outline.text(index - 1)?.toLowerCase() === 'from' ? 'apexCustomObject' : 'apexQueryField';
    }
    if (afterDot) return isField(outline, index, start) ? 'apexField' : null;
    if (FIELD_NAMES.has(token.type) && isNamedArgument(outline, index)) return 'apexField';
    if (token.type === 'SOQL') {
        const isType = outline.tokens[index + 1] !== undefined && isWord(outline.tokens[index + 1].type)
            || outline.text(index + 1) === '>';
        return isType ? 'apexClassName' : 'apexIdentifier';
    }
    return null;
}

function isWord(type: string): boolean {
    return !['OPERATOR', 'STRING', 'NUMBER', 'ANNOTATION', 'BAD_CHARACTER'].includes(type);
}

/** Colors a standalone .soql file: white keywords, blue fields and USER_MODE, teal objects, light-blue bound vars. */
function soqlTokenType(outline: ApexOutline, index: number): string {
    const token = outline.tokens[index];
    const lower = token.text.toLowerCase();
    const prev = outline.text(index - 1);
    const start = outline.startOfChain(index);
    if (prev === ':') return 'apexIdentifier';
    if (prev?.toLowerCase() === 'from') return 'apexCustomObject';
    if (ApexWords.QUERY_MODES.has(lower)) return 'apexKeyword';
    if (ApexWords.SOQL.has(lower) || ApexWords.QUERY_ONLY.has(lower) || ApexWords.LITERALS.has(lower)) return 'apexSoql';
    if (token.type === 'NUMBER') return 'apexNumber';
    if (token.type === 'STRING') return 'apexString';
    if (token.type === 'OPERATOR') return 'apexOperator';
    if (token.type === 'LINE_COMMENT') return 'apexLineComment';
    if (token.type === 'BLOCK_COMMENT') return 'apexBlockComment';
    if (start < index) return soqlTokenType(outline, start);
    return 'apexQueryField';
}

export class ApexSemanticTokensProvider implements vscode.DocumentSemanticTokensProvider {
    constructor(private readonly resolver: ApexResolver) {}

    provideDocumentSemanticTokens(document: vscode.TextDocument): vscode.SemanticTokens {
        const builder = new vscode.SemanticTokensBuilder();
        const info = this.resolver.outline(document.uri.fsPath, document.getText());
        if (!info) return builder.build();
        const outline = info.outline;
        let previousLine = 0;
        let previousChar = 0;
        const push = (offset: number, length: number, type: string): void => {
            if (length <= 0) return;
            const pos = document.positionAt(offset);
            const line = pos.line;
            const char = pos.character;
            if (line === previousLine && char < previousChar) return; // semantic tokens must be sorted
            builder.push(line, char, length, APEX_TOKEN_TYPES.indexOf(type), 0);
            previousLine = line;
            previousChar = char;
        };

        for (let i = 0; i < outline.tokens.length; i++) {
            const token = outline.tokens[i];
            if (info.isQuery) {
                push(token.offset, token.text.length, soqlTokenType(outline, i));
            } else {
                const contextual = isWord(token.type) ? colorOf(outline, i) : null;
                push(token.offset, token.text.length, contextual ?? tokenTypeOf(token) ?? 'apexOperator');
            }
        }
        return builder.build();
    }
}
