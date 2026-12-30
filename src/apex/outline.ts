// Port of ApexOutline.kt: pattern-based outline over the lexer's tokens, tolerant of half-typed code.
import { LexToken, outlineTokens } from './lexer';

export type Kind = 'CLASS' | 'METHOD' | 'CONSTRUCTOR' | 'VARIABLE';

export interface Declaration {
    kind: Kind;
    name: string;
    index: number;
    type: string | null;
    owner: Declaration | null;
    scope: [number, number];
    parameterCount: number;
}

const NOT_WORDS = new Set<string>(['OPERATOR', 'STRING', 'NUMBER', 'ANNOTATION', 'BAD_CHARACTER']);
const NOT_TYPES = new Set<string>(['KEYWORD', 'CONTROL', 'DML', 'SOQL', 'LITERAL']);
const RESERVED_TYPES = new Set(['void', 'order', 'group']);
const NOT_NAMES = new Set<string>(['KEYWORD', 'CONTROL']);
const ACCESS_MODES = new Set(['user_mode', 'system_mode']);
const OPENING = new Set(['(', '[', '{']);
const CLOSING: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const GENERIC_PUNCTUATION = new Set(['.', ',', '[', ']']);
const CLASS_WORDS = new Set(['class', 'interface', 'enum']);
const AFTER_VARIABLE = new Set(['=', ';', ',', ')', ':', '{']);

export class ApexOutline {
    readonly tokens: LexToken[];
    readonly isQuery: boolean;
    private readonly partner: number[];
    private readonly around: number[];
    readonly classes: Declaration[];
    readonly declarations: Declaration[];

    constructor(text: string, isQuery = false) {
        this.isQuery = isQuery;
        this.tokens = outlineTokens(text);
        this.partner = this.tokens.map(() => -1);
        this.around = this.tokens.map(() => -1);
        this.matchBrackets();
        this.matchGenerics();
        this.classes = this.findClasses();
        this.declarations = isQuery ? [] : [...this.classes, ...this.findMembersAndVariables()];
    }

    text(index: number): string | undefined {
        return this.tokens[index]?.text;
    }

    private matches(index: number, other: string): boolean {
        return this.tokens[index]?.text.toLowerCase() === other.toLowerCase();
    }

    private isWord(index: number): boolean {
        const t = this.tokens[index];
        return !!t && !NOT_WORDS.has(t.type);
    }

    /** Token index at [offset], or -(insertionPoint + 1) when offset falls between tokens. */
    indexAt(offset: number): number {
        let low = 0;
        let high = this.tokens.length - 1;
        while (low <= high) {
            const mid = (low + high) >>> 1;
            const t = this.tokens[mid];
            if (t.end <= offset) low = mid + 1;
            else if (t.offset > offset) high = mid - 1;
            else return mid;
        }
        return -(low + 1);
    }

    bracketAround(index: number): number {
        return this.around[index] ?? -1;
    }

    partnerOf(index: number): number {
        return this.partner[index] ?? -1;
    }

    /** Index of the first word in a dotted chain: `a` when [index] is at `c` in `a.b.c`. */
    startOfChain(index: number): number {
        let i = index;
        while (this.text(i - 1) === '.' && this.isWord(i - 2)) i -= 2;
        return i;
    }

    classAround(index: number): Declaration | null {
        let best: Declaration | null = null;
        for (const d of this.classes) {
            if (index >= d.scope[0] && index <= d.scope[1] && (!best || d.scope[0] > best.scope[0])) best = d;
        }
        return best;
    }

    membersOf(owner: Declaration): Declaration[] {
        return this.declarations.filter(d => d.owner === owner);
    }

    /** Nearest local variable or parameter with this name visible at [index]. */
    localAt(index: number, name: string): Declaration | null {
        let found: Declaration | null = null;
        for (const d of this.declarations) {
            if (d.kind === 'VARIABLE' && d.owner === null && index >= d.scope[0] && index <= d.scope[1]
                && d.name.toLowerCase() === name.toLowerCase()) found = d;
        }
        return found;
    }

    argumentCount(open: number): number {
        const close = this.partnerOf(open);
        if (close < 0 || close === open + 1) return 0;
        let count = 1;
        for (let i = open + 1; i < close; i++) {
            if (this.tokens[i].text === ',' && this.around[i] === open) count++;
        }
        return count;
    }

    /** Opening `[` of the SOQL query around [index], or -1. */
    queryAround(index: number): number {
        let open = this.bracketAround(index);
        while (open >= 0) {
            const next = this.tokens[open + 1];
            if (this.text(open) === '[' && next && (next.text.toLowerCase() === 'select' || next.text.toLowerCase() === 'find')) {
                return open;
            }
            open = this.bracketAround(open);
        }
        return -1;
    }

    inQuery(index: number): boolean {
        return this.isQuery || this.queryAround(index) >= 0;
    }

    /** Object named in the FROM clause that applies at [index] inside a SOQL query. */
    queriedObject(index: number): string | null {
        const level = this.around[index] ?? -1;
        if (level < 0 && !this.isQuery) return null;
        const close = this.partner[level] >= 0 ? this.partner[level] : this.tokens.length;
        for (let i = level + 1; i < close; i++) {
            if (this.around[i] === level && this.matches(i, 'from')) return this.text(i + 1) ?? null;
        }
        return null;
    }

    private matchBrackets(): void {
        const open: number[] = [];
        this.tokens.forEach((token, i) => {
            const closes = CLOSING[token.text];
            if (closes !== undefined) {
                let start = -1;
                for (let j = open.length - 1; j >= 0; j--) {
                    if (this.tokens[open[j]].text === closes) { start = j; break; }
                }
                if (start >= 0) {
                    open.length = start + 1;
                    const o = open.pop()!;
                    this.partner[o] = i;
                    this.partner[i] = o;
                }
            }
            this.around[i] = open.length > 0 ? open[open.length - 1] : -1;
            if (OPENING.has(token.text)) open.push(i);
        });
    }

    private matchGenerics(): void {
        for (let start = 0; start < this.tokens.length; start++) {
            if (this.tokens[start].text !== '<' || this.partner[start] >= 0 || start === 0 || !this.isWord(start - 1)) continue;
            const open: number[] = [];
            let i = start;
            while (i < this.tokens.length) {
                const t = this.tokens[i];
                if (t.text === '<') {
                    open.push(i);
                } else if (t.text === '>') {
                    const o = open.pop();
                    if (o !== undefined) { this.partner[o] = i; this.partner[i] = o; }
                    if (open.length === 0) break;
                } else if (t.text === ',') {
                    this.around[i] = open[open.length - 1];
                } else if (!this.isWord(i) && !GENERIC_PUNCTUATION.has(t.text)) {
                    break;
                }
                i++;
            }
            if (open.length > 0) { // a comparison after all
                for (let j = start; j < Math.min(i, this.tokens.length); j++) {
                    if (this.tokens[j].text === '<' || this.tokens[j].text === '>') this.partner[j] = -1;
                    if (this.tokens[j].text === ',') this.around[j] = this.around[start];
                }
            }
        }
    }

    private findClasses(): Declaration[] {
        const result: Declaration[] = [];
        for (let i = 0; i < this.tokens.length; i++) {
            if (!CLASS_WORDS.has(this.tokens[i].text.toLowerCase()) || this.text(i - 1) === '.') continue;
            const nameTok = this.tokens[i + 1];
            if (!nameTok || !this.isWord(i + 1)) continue;
            let open = -1;
            for (let j = i + 2; j < Math.min(i + 200, this.tokens.length); j++) {
                if (this.tokens[j].text === '{') { open = j; break; }
            }
            if (open < 0) continue;
            let extendsIdx = -1;
            for (let j = i + 2; j < open; j++) {
                if (this.matches(j, 'extends')) { extendsIdx = j; break; }
            }
            let owner: Declaration | null = null;
            for (const d of result) {
                if (i >= d.scope[0] && i <= d.scope[1] && (!owner || d.scope[0] > owner.scope[0])) owner = d;
            }
            result.push({
                kind: 'CLASS',
                name: nameTok.text,
                index: i + 1,
                type: extendsIdx >= 0 ? this.typeStartingAt(extendsIdx + 1) : null,
                owner,
                scope: [open, this.closeOf(open)],
                parameterCount: 0,
            });
        }
        return result;
    }

    private findMembersAndVariables(): Declaration[] {
        const result: Declaration[] = [];
        for (let i = 0; i < this.tokens.length; i++) {
            const token = this.tokens[i];
            if (!this.isWord(i)) continue;
            if (NOT_NAMES.has(token.type) && !ACCESS_MODES.has(token.text.toLowerCase())) continue;
            const next = this.text(i + 1);
            const container = this.around[i];
            const owner = this.classes.find(d => d.scope[0] === container) ?? null;

            // Enum constants: words directly inside the enum's braces
            if (owner && this.matches(owner.index - 1, 'enum')) {
                result.push({ kind: 'VARIABLE', name: token.text, index: i, type: owner.name, owner, scope: owner.scope, parameterCount: 0 });
                continue;
            }
            if (next === '(' && owner && this.matches(i, owner.name) && this.typeEndingAt(i - 1) === null) {
                result.push({ kind: 'CONSTRUCTOR', name: token.text, index: i, type: owner.name, owner, scope: owner.scope, parameterCount: this.argumentCount(i + 1) });
                continue;
            }
            if (next !== '(' && (!next || !AFTER_VARIABLE.has(next))) continue;
            if (next === '(' && !owner) continue;
            if (this.inQuery(i)) continue;
            const type = this.typeEndingAt(i - 1);
            if (type === null) continue;

            if (next === '(') {
                result.push({ kind: 'METHOD', name: token.text, index: i, type, owner: owner!, scope: owner!.scope, parameterCount: this.argumentCount(i + 1) });
            } else if (owner) {
                result.push({ kind: 'VARIABLE', name: token.text, index: i, type, owner, scope: owner.scope, parameterCount: 0 });
            } else {
                result.push({ kind: 'VARIABLE', name: token.text, index: i, type, owner: null, scope: [i, this.endOfLocalScope(i)], parameterCount: 0 });
            }
        }
        return result;
    }

    private closeOf(open: number): number {
        return this.partner[open] >= 0 ? this.partner[open] : this.tokens.length - 1;
    }

    private endOfLocalScope(index: number): number {
        const open = this.bracketAround(index);
        if (open < 0) return this.tokens.length - 1;
        if (this.tokens[open].text !== '(') return this.closeOf(open);
        const close = this.closeOf(open);
        if (this.text(close + 1) === '{') return this.closeOf(close + 1);
        for (let i = close + 1; i <= this.tokens.length - 1; i++) {
            if (this.tokens[i].text === ';') return i;
        }
        return this.tokens.length - 1;
    }

    private typeEndingAt(end: number): string | null {
        let i = end;
        if (this.text(i) === ']') {
            if (this.text(i - 1) === '[') i -= 2;
            else return null;
        }
        if (this.text(i) === '>') i = this.partnerOf(i) - 1;
        const word = this.tokens[i];
        if (!word || !this.isWord(i) || (NOT_TYPES.has(word.type) && !RESERVED_TYPES.has(word.text.toLowerCase()))) return null;
        while (this.text(i - 1) === '.' && this.isWord(i - 2)) i -= 2;
        if (word.text.toLowerCase() === 'user' && this.text(i - 1)?.toLowerCase() === 'as') return null;
        let out = '';
        for (let j = i; j <= end; j++) out += this.tokens[j].text;
        return out;
    }

    private typeStartingAt(start: number): string {
        let end = start;
        while (this.text(end + 1) === '.') end += 2;
        let out = '';
        for (let j = start; j <= Math.min(end, this.tokens.length - 1); j++) out += this.tokens[j].text;
        return out;
    }
}
