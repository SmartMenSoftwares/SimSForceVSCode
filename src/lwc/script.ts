// Port of LwcScript in LwcNavigation.kt: reads members, imports and exports from JS/TS by code patterns.
class Token {
    constructor(readonly text: string, readonly offset: number, readonly startsLine: boolean) {}
    get isWord(): boolean {
        const c = this.text[0];
        return /[A-Za-z_$#]/.test(c);
    }
}

interface Member { name: string; offset: number; isSetter: boolean }

export interface ImportedName { name: string; offset: number; local: string; localOffset: number }
export interface NameList { names: ImportedName[]; source: string; range: [number, number] }

const OPENING = new Set(['(', '[', '{']);
const CLOSING = new Set([')', ']', '}']);
const BEFORE_VARIABLE = new Set(['{', '[', ',', ':', '.']);
const NAME_STARTS = new Set(['*', '[', '{']);
const MODIFIERS = new Set([
    'static', 'async', 'get', 'set',
    'public', 'private', 'protected', 'readonly', 'declare', 'override', 'abstract', 'accessor',
]);

function isNamePart(c: string): boolean {
    return /[A-Za-z0-9_$]/.test(c);
}

export class LwcScript {
    private readonly tokens: Token[];
    private readonly partners: Map<number, number>;
    private readonly members: Member[];
    readonly imports: NameList[] = [];
    readonly exports: NameList[] = [];
    readonly exportAll: string[] = [];
    private readonly declared = new Map<string, number>();
    private readonly exportedNames = new Set<string>();

    constructor(private readonly source: string) {
        this.tokens = this.tokenize();
        this.partners = this.matchBrackets();
        const body = this.classBody();
        this.members = body === null ? [] : this.readMembers(body);
        this.readModule();
    }

    /** Where a top-level variable, function or class is declared. */
    declaration(name: string): number | undefined {
        return this.declared.get(name);
    }

    exportedDeclaration(name: string): number | undefined {
        return this.exportedNames.has(name) ? this.declared.get(name) : undefined;
    }

    /** True for the name in object.name, but not in ...name. */
    isProperty(offset: number): boolean {
        const index = this.tokens.findIndex(t => t.offset === offset);
        return index >= 0 && this.text(index - 1) === '.' && this.text(index - 2) !== '.';
    }

    /** Where [name] is declared. For a getter and setter pair, the getter. */
    find(name: string): number | undefined {
        const matches = this.members.filter(m => m.name === name);
        return (matches.find(m => !m.isSetter) ?? matches[0])?.offset ?? this.assignment(name);
    }

    /** True when the name at [offset] declares a class member or is a field set with this.name = ... */
    isMember(offset: number): boolean {
        return this.members.some(m => m.offset === offset)
            || (() => {
                const index = this.tokens.findIndex(t => t.offset === offset);
                return index >= 0 && this.text(index - 1) === '.' && this.text(index - 2) === 'this';
            })();
    }

    private assignment(name: string): number | undefined {
        const index = this.tokens.findIndex((t, i) =>
            t.text === name && this.text(i - 1) === '.' && this.text(i - 2) === 'this'
            && this.text(i + 1) === '=' && this.text(i + 2) !== '=');
        return index >= 0 ? this.tokens[index].offset : undefined;
    }

    private readModule(): void {
        let exported = false;
        const declare = (index: number): void => {
            const token = this.tokens[index];
            if (!token || !token.isWord) return;
            if (!this.declared.has(token.text)) this.declared.set(token.text, token.offset);
            if (exported) this.exportedNames.add(token.text);
        };
        let i = 0;
        while (i < this.tokens.length) {
            switch (this.text(i)) {
                case 'import':
                    if (this.text(i + 1) !== '(' && this.text(i + 1) !== '.') {
                        let end = i + 1;
                        let names: ImportedName[] = [];
                        while (end < this.tokens.length && this.text(end) !== 'from'
                            && this.text(end) !== ';' && !this.isString(end)) {
                            if (this.text(end) === '{') names = this.namesIn(end);
                            end = this.text(end) === '{' ? this.after(end) : end + 1;
                        }
                        if (this.text(end) === 'from') this.imports.push(this.nameList(names, i, end));
                        i = end;
                    }
                    break;
                case 'export':
                    exported = this.text(i + 1) !== 'default';
                    if (this.text(i + 1) === '{') {
                        this.exports.push(this.nameList(this.namesIn(i + 1), i, this.after(i + 1)));
                        exported = false;
                    } else if (this.text(i + 1) === '*') {
                        if (this.text(i + 2) === 'from') this.exportAll.push(this.unquoted(i + 3));
                        exported = false;
                    }
                    break;
                case 'const':
                case 'let':
                case 'var':
                    i = this.readVariables(i + 1, declare);
                    exported = false;
                    continue;
                case 'function':
                case 'class':
                    declare(this.text(i + 1) === '*' ? i + 2 : i + 1);
                    exported = false;
                    break;
            }
            i = OPENING.has(this.text(i) ?? '') ? this.after(i) : i + 1;
        }
    }

    /** Reads `a = 1, { b, c: d } = e` from [start] and returns the index after it. */
    private readVariables(start: number, declare: (index: number) => void): number {
        let i = start;
        let atName = true;
        while (i < this.tokens.length) {
            const token = this.tokens[i];
            if (token.text === ';') return i + 1;
            if (!atName && token.startsLine && token.isWord && !this.continues(i - 1)) return i;
            if (atName && OPENING.has(token.text)) {
                for (let j = i + 1; j < this.after(i) - 1; j++) {
                    if (BEFORE_VARIABLE.has(this.text(j - 1) ?? '') && this.text(j + 1) !== ':') declare(j);
                }
            } else if (atName) {
                declare(i);
            }
            atName = token.text === ',';
            i = OPENING.has(token.text) ? this.after(i) : i + 1;
        }
        return i;
    }

    private namesIn(open: number): ImportedName[] {
        const names: ImportedName[] = [];
        let i = open + 1;
        const end = this.after(open) - 1;
        while (i < end) {
            const name = this.tokens[i];
            if (!name) break;
            const local = this.text(i + 1) === 'as' ? (this.tokens[i + 2] ?? name) : name;
            if (name.isWord) names.push({ name: name.text, offset: name.offset, local: local.text, localOffset: local.offset });
            i += local !== name ? 3 : 1;
        }
        return names;
    }

    /** [from] is where the word `from` is, if there is one. */
    private nameList(names: ImportedName[], start: number, from: number): NameList {
        const source = this.text(from) === 'from' ? this.unquoted(from + 1) : '';
        const end = this.tokens[from]?.offset ?? this.source.length;
        return { names, source, range: [this.tokens[start].offset, end] };
    }

    private isString(index: number): boolean {
        const t = this.text(index);
        return t !== undefined && (t[0] === '"' || t[0] === "'");
    }

    private unquoted(index: number): string {
        const t = this.text(index);
        return t && this.isString(index) ? t.replace(/^['"]|['"]$/g, '') : '';
    }

    /** The index of the { that opens the component class. */
    private classBody(): number | null {
        const classes: number[] = [];
        for (let i = 0; i < this.tokens.length; i++) {
            if (this.text(i) === 'class' && this.text(i - 1) !== '.' && this.tokens[i + 1]?.text !== ':') classes.push(i);
        }
        const exported = this.tokens.findIndex((_, i) => this.text(i) === 'export' && this.text(i + 1) === 'default');
        const exportedName = exported >= 0 ? this.text(exported + 2) : undefined;
        let i = classes.find(c => this.text(c - 1) === 'default')
            ?? classes.find(c => this.text(c + 1) === exportedName)
            ?? classes[0];
        if (i === undefined) return null;
        while (i < this.tokens.length && this.text(i) !== '{') {
            i = this.text(i) === '(' ? this.after(i) : i + 1;
        }
        return i < this.tokens.length ? i : null;
    }

    private readMembers(open: number): Member[] {
        const end = this.partners.get(open) ?? this.tokens.length;
        const found: Member[] = [];
        let i = open + 1;
        while (i < end) {
            // Decorators: @api, @wire(getRecord, { ... })
            while (this.text(i) === '@') {
                i += 2;
                while (this.text(i) === '.') i += 2;
                if (this.text(i) === '(') i = this.after(i);
            }
            let isSetter = false;
            while (i + 1 < end && MODIFIERS.has(this.text(i) ?? '')
                && (this.tokens[i + 1]?.isWord || NAME_STARTS.has(this.text(i + 1) ?? ''))) {
                isSetter = this.text(i) === 'set';
                i++;
            }
            if (this.text(i) === '*') i++;
            const token = i < end ? this.tokens[i] : undefined;
            if (!token) break;
            if (token.isWord) found.push({ name: token.text, offset: token.offset, isSetter });
            i = this.endOfMember(i, end);
        }
        return found;
    }

    /** The index after the member whose name is at [start]. */
    private endOfMember(start: number, end: number): number {
        if (this.text(start) === ';') return start + 1;
        if (this.text(start) === '{') return this.after(start); // static { ... }
        let i = OPENING.has(this.text(start) ?? '') ? this.after(start) : start + 1;
        const isMethod = this.text(i) === '(' || this.text(i) === '<';
        while (i < end) {
            const token = this.tokens[i];
            if (token.text === ';') return i + 1;
            if (isMethod && token.text === '{') return this.after(i);
            // A field without a semicolon ends where the next line starts a new member
            if (token.startsLine && (token.isWord || token.text === '@') && !this.continues(i - 1)) return i;
            i = OPENING.has(token.text) ? this.after(i) : i + 1;
        }
        return end;
    }

    /** True when a line cannot end after this token: `total =` or `a +`. */
    private continues(index: number): boolean {
        const t = this.text(index);
        return t !== undefined && t.length === 1 && '=+-*/%&|^<>?:,.!~'.includes(t);
    }

    private after(open: number): number {
        return (this.partners.get(open) ?? this.tokens.length) + 1;
    }

    private matchBrackets(): Map<number, number> {
        const result = new Map<number, number>();
        const stack: number[] = [];
        this.tokens.forEach((token, i) => {
            if (OPENING.has(token.text)) stack.push(i);
            else if (CLOSING.has(token.text) && stack.length > 0) result.set(stack.pop()!, i);
        });
        return result;
    }

    private text(index: number): string | undefined {
        return this.tokens[index]?.text;
    }

    // ---------- Tokens. Comments are dropped; a string, template or regular expression is one token. ----------

    private tokenize(): Token[] {
        const result: Token[] = [];
        let i = 0;
        let startsLine = true;
        while (i < this.source.length) {
            const c = this.source[i];
            let end: number;
            if (c === '\n') { startsLine = true; i++; continue; }
            if (/\s/.test(c)) { i++; continue; }
            if (this.source.startsWith('//', i)) { i = this.indexOrEnd('\n', i); continue; }
            if (this.source.startsWith('/*', i)) { i = Math.min(this.indexOrEnd('*/', i + 2) + 2, this.source.length); continue; }
            if (c === "'" || c === '"') end = this.endOfString(i);
            else if (c === '`') end = this.endOfTemplate(i);
            else if (c === '/' && this.startsRegex(result[result.length - 1])) end = this.endOfRegex(i);
            else if (isNamePart(c) || c === '#') {
                let j = i + 1;
                while (j < this.source.length && isNamePart(this.source[j])) j++;
                end = j;
            } else end = i + 1;
            result.push(new Token(this.source.substring(i, end), i, startsLine));
            startsLine = false;
            i = end;
        }
        return result;
    }

    private indexOrEnd(text: string, from: number): number {
        const found = this.source.indexOf(text, from);
        return found < 0 ? this.source.length : found;
    }

    private endOfString(start: number): number {
        let i = start + 1;
        while (i < this.source.length && this.source[i] !== this.source[start] && this.source[i] !== '\n') {
            i += this.source[i] === '\\' ? 2 : 1;
        }
        return Math.min(i + 1, this.source.length);
    }

    private endOfTemplate(start: number): number {
        let i = start + 1;
        while (i < this.source.length && this.source[i] !== '`') {
            if (this.source[i] === '\\') i += 2;
            else if (this.source.startsWith('${', i)) i = this.endOfPlaceholder(i + 2);
            else i++;
        }
        return Math.min(i + 1, this.source.length);
    }

    private endOfPlaceholder(start: number): number {
        let i = start;
        let depth = 1;
        while (i < this.source.length) {
            const c = this.source[i];
            if (c === "'" || c === '"') { i = this.endOfString(i); continue; }
            if (c === '`') { i = this.endOfTemplate(i); continue; }
            if (c === '{') depth++;
            else if (c === '}' && --depth === 0) return i + 1;
            i++;
        }
        return this.source.length;
    }

    /** A slash divides after a value, and starts a regular expression anywhere else. */
    private startsRegex(previous?: Token): boolean {
        if (!previous) return true;
        return ['return', 'typeof', 'case'].includes(previous.text)
            || (previous.text.length === 1 && '(,=:[!&|?{};+-*%<>~^'.includes(previous.text));
    }

    private endOfRegex(start: number): number {
        let i = start + 1;
        let inBrackets = false;
        while (i < this.source.length && this.source[i] !== '\n') {
            const c = this.source[i];
            if (c === '\\') i++;
            else if (c === '[') { inBrackets = true; i++; }
            else if (c === ']') { inBrackets = false; i++; }
            else if (c === '/' && !inBrackets) return i + 1;
            else i++;
        }
        return Math.min(i, this.source.length);
    }
}
