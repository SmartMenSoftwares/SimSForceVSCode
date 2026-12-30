// Port of ApexLanguage.kt / ApexHighlighting.kt: stateless lexer that classifies words without context.

export type ApexTokenType =
    | 'KEYWORD' | 'CONTROL' | 'TYPE' | 'COLLECTION' | 'DML' | 'SOQL' | 'PLATFORM'
    | 'ANNOTATION' | 'LITERAL' | 'CONSTANT' | 'CUSTOM_FIELD' | 'METHOD_CALL'
    | 'CLASS_NAME' | 'IDENTIFIER' | 'STRING' | 'NUMBER' | 'LINE_COMMENT'
    | 'BLOCK_COMMENT' | 'OPERATOR' | 'WHITE_SPACE' | 'BAD_CHARACTER';

export const ApexWords = {
    KEYWORDS: new Set([
        'abstract', 'after', 'before', 'class', 'enum', 'extends', 'final', 'global', 'implements',
        'inherited', 'instanceof', 'interface', 'on', 'override', 'private', 'protected', 'public',
        'sharing', 'static', 'super', 'testmethod', 'this', 'transient', 'trigger', 'virtual', 'void',
        'webservice', 'with', 'without',
    ]),
    CONTROL: new Set([
        'break', 'catch', 'continue', 'do', 'else', 'finally', 'for', 'if', 'new', 'return', 'switch',
        'system_mode', 'throw', 'try', 'user_mode', 'when', 'while',
    ]),
    TYPES: new Set([
        'blob', 'boolean', 'date', 'datetime', 'decimal', 'double', 'exception', 'id', 'integer',
        'long', 'object', 'sobject', 'sobjecttype', 'string', 'time',
    ]),
    COLLECTIONS: new Set(['list', 'map', 'set']),
    DML: new Set(['insert', 'update', 'delete', 'upsert', 'merge', 'undelete']),
    SOQL: new Set([
        'select', 'from', 'where', 'and', 'or', 'not', 'in', 'like', 'limit', 'offset', 'order', 'by',
        'group', 'having', 'asc', 'desc', 'nulls', 'first', 'last', 'includes', 'excludes', 'typeof',
        'end', 'using', 'scope', 'rollup', 'cube', 'count',
    ]),
    QUERY_ONLY: new Set(['with', 'for', 'update', 'when', 'then', 'else']),
    QUERY_MODES: new Set(['user_mode', 'system_mode', 'security_enforced']),
    PLATFORM: new Set([
        'system', 'database', 'schema', 'test', 'apexpages', 'limits', 'math', 'json', 'http',
        'httprequest', 'httpresponse', 'userinfo', 'messaging', 'approval', 'crypto', 'encodingutil',
        'eventbus', 'search', 'flow', 'auth', 'cache',
    ]),
    LITERALS: new Set(['null', 'true', 'false']),
    CUSTOM_SUFFIXES: [
        '__c', '__r', '__mdt', '__e', '__x', '__b', '__kav', '__share', '__history', '__feed', '__pc', '__pr',
    ],
};

export interface LexToken {
    type: ApexTokenType;
    text: string;
    offset: number;
    end: number;
}

function isWordChar(ch: string): boolean {
    return /[A-Za-z0-9_]/.test(ch);
}

function classify(word: string): ApexTokenType {
    const w = word.toLowerCase();
    if (ApexWords.LITERALS.has(w)) return 'LITERAL';
    if (ApexWords.DML.has(w)) return 'DML';
    if (ApexWords.SOQL.has(w)) return 'SOQL';
    if (ApexWords.CONTROL.has(w)) return 'CONTROL';
    if (ApexWords.KEYWORDS.has(w)) return 'KEYWORD';
    if (ApexWords.COLLECTIONS.has(w)) return 'COLLECTION';
    if (ApexWords.TYPES.has(w)) return 'TYPE';
    if (ApexWords.PLATFORM.has(w)) return 'PLATFORM';
    if (ApexWords.CUSTOM_SUFFIXES.some(suffix => w.endsWith(suffix))) return 'CUSTOM_FIELD';
    if (word.length > 1 && word === word.toUpperCase() && /[A-Za-z]/.test(word)) return 'CONSTANT';
    if (word[0] >= 'A' && word[0] <= 'Z') return 'CLASS_NAME';
    return 'IDENTIFIER';
}

/** Splits text into words/punctuation without dropping whitespace (unlike ApexOutline.tokens). */
export function lex(text: string): LexToken[] {
    const out: LexToken[] = [];
    let i = 0;
    const end = text.length;
    while (i < end) {
        const start = i;
        const c = text[i];
        let type: ApexTokenType;
        if (/\s/.test(c)) {
            i++;
            while (i < end && /\s/.test(text[i])) i++;
            type = 'WHITE_SPACE';
        } else if (c === '/' && text[i + 1] === '/') {
            i += 2;
            while (i < end && text[i] !== '\n') i++;
            type = 'LINE_COMMENT';
        } else if (c === '/' && text[i + 1] === '*') {
            i += 2;
            while (i < end && !(text[i] === '*' && text[i + 1] === '/')) i++;
            i = Math.min(i + 2, end);
            type = 'BLOCK_COMMENT';
        } else if (c === "'") {
            i++;
            while (i < end && text[i] !== "'" && text[i] !== '\n') {
                if (text[i] === '\\') i++;
                i++;
            }
            i = Math.min(i + 1, end);
            type = 'STRING';
        } else if (/[0-9]/.test(c)) {
            i++;
            while (i < end && (/[A-Za-z0-9]/.test(text[i]) || text[i] === '.')) i++;
            type = 'NUMBER';
        } else if (c === '@' && i + 1 < end && isWordChar(text[i + 1])) {
            i++;
            while (i < end && isWordChar(text[i])) i++;
            type = 'ANNOTATION';
        } else if (isWordChar(c)) {
            i++;
            while (i < end && isWordChar(text[i])) i++;
            type = classify(text.substring(start, i));
        } else {
            i++;
            type = 'OPERATOR';
        }
        out.push({ type, text: text.substring(start, i), offset: start, end: i });
    }
    return out;
}

/** Tokens without whitespace or comments, matching ApexOutline.tokenize. */
export function outlineTokens(text: string): LexToken[] {
    return lex(text).filter(t => t.type !== 'WHITE_SPACE' && t.type !== 'LINE_COMMENT' && t.type !== 'BLOCK_COMMENT');
}

export function isTestClass(text: string): boolean {
    if (!text.toLowerCase().includes('@istest')) return false;
    return lex(text).some(t => t.type === 'ANNOTATION' && t.text.toLowerCase() === '@istest');
}
