// Port of LwcTemplate.kt and LwcResolver / LwcModules in LwcNavigation.kt.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { documentText, readText, walkFiles, workspaceRoot } from '../util';
import { ApexResolver, Target } from '../apex/resolver';
import { ImportedName, LwcScript, NameList } from './script';

export const LWC_DIRECTIVES = new Set([
    'key', 'if:true', 'if:false', 'for:each', 'for:item', 'for:index',
    'lwc:if', 'lwc:elseif', 'lwc:else', 'lwc:ref', 'lwc:spread', 'lwc:on', 'lwc:dom', 'lwc:is', 'lwc:external',
    'lwc:inner-html', 'lwc:slot-bind', 'lwc:slot-data', 'lwc:render-mode', 'lwc:preserve-comments',
]);

export const VARIABLE_DIRECTIVES = new Set(['for:item', 'for:index', 'lwc:slot-data']);

export function isDirective(name: string): boolean {
    return LWC_DIRECTIVES.has(name.toLowerCase()) || name.toLowerCase().startsWith('iterator:');
}

export function isComponentTag(name: string): boolean {
    return name.includes('-');
}

export function isLwcTemplate(file: string): boolean {
    const normalized = file.split(path.sep).join('/');
    return normalized.includes('/lwc/') && normalized.toLowerCase().endsWith('.html');
}

export interface HtmlAttribute {
    name: string;
    nameOffset: number;
    value: string;
    valueOffset: number;
}

export interface HtmlTag {
    name: string;
    nameOffset: number;
    start: number;
    end: number;
    children: HtmlTag[];
    attributes: HtmlAttribute[];
}

/** Lightweight HTML tag/attribute scan that tolerates half-typed templates. */
export function parseHtmlTags(text: string): HtmlTag[] {
    const root: HtmlTag = { name: '', nameOffset: 0, start: 0, end: text.length, children: [], attributes: [] };
    const stack: HtmlTag[] = [root];
    const tagNameRe = /[A-Za-z][A-Za-z0-9:._-]*/g;
    let i = 0;
    while (i < text.length) {
        if (text[i] !== '<') { i++; continue; }
        if (text.startsWith('<!--', i)) {
            const end = text.indexOf('-->', i + 4);
            i = end < 0 ? text.length : end + 3;
            continue;
        }
        const closing = text[i + 1] === '/';
        tagNameRe.lastIndex = closing ? i + 2 : i + 1;
        const nameMatch = tagNameRe.exec(text);
        if (!nameMatch || nameMatch.index !== (closing ? i + 2 : i + 1)) { i++; continue; }
        const name = nameMatch[0];
        // Find the closing '>' outside quoted values and {expressions} (which may contain '>').
        let j = nameMatch.index + name.length;
        let quote = '';
        let braces = 0;
        while (j < text.length) {
            const c = text[j];
            if (quote) {
                if (c === quote) quote = '';
            } else if (c === '"' || c === "'") quote = c;
            else if (c === '{') braces++;
            else if (c === '}' && braces > 0) braces--;
            else if (c === '>' && braces === 0) break;
            j++;
        }
        const end = j < text.length ? j + 1 : text.length;
        const raw = text.substring(i, end);
        const attrsEnd = raw.trimEnd().endsWith('/>') ? end - 2 : end - 1;
        if (closing) {
            for (let k = stack.length - 1; k >= 1; k--) {
                if (stack[k].name.toLowerCase() === name.toLowerCase()) {
                    stack.length = k + 1;
                    for (let m = k; m >= 1; m--) stack[m].end = end;
                    break;
                }
            }
            i = end;
            continue;
        }
        const attrStart = nameMatch.index + name.length;
        const attrSource = text.substring(attrStart, Math.max(attrStart, attrsEnd));
        const attributes: HtmlAttribute[] = [];
        const attrRe = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>/=]+)))?/g;
        let a: RegExpExecArray | null;
        while ((a = attrRe.exec(attrSource)) !== null) {
            const value = a[2] ?? a[3] ?? a[4] ?? '';
            const valueIndex = a[0].indexOf(value, a[1].length);
            attributes.push({
                name: a[1],
                nameOffset: attrStart + a.index,
                value,
                valueOffset: valueIndex >= 0 ? attrStart + a.index + valueIndex : attrStart + a.index + a[1].length,
            });
        }
        const tag: HtmlTag = {
            name,
            nameOffset: nameMatch.index,
            start: i,
            end: text.length,
            children: [],
            attributes,
        };
        stack[stack.length - 1].children.push(tag);
        if (!/\/>$/.test(raw.trim()) && !['br', 'hr', 'img', 'input', 'meta', 'link'].includes(name.toLowerCase())) {
            stack.push(tag);
        }
        i = end;
    }
    return root.children;
}

function isNamePart(c: string): boolean {
    return /[A-Za-z0-9_$]/.test(c);
}

/** The name at [offset] if it is the first one in an {expression}: `row` in {row.name}. */
export function rootNameAt(text: string, offset: number): string | undefined {
    if (offset < 0 || offset > text.length) return undefined;
    let start = offset;
    let end = offset;
    while (start > 0 && isNamePart(text[start - 1])) start--;
    while (end < text.length && isNamePart(text[end])) end++;
    if (start === end || /\d/.test(text[start])) return undefined;
    const open = Math.max(text.lastIndexOf('{', start - 1), text.lastIndexOf('}', start - 1));
    const close = text.slice(end).search(/[{}]/);
    const closeIndex = close < 0 ? -1 : end + close;
    if (open < 0 || text[open] !== '{' || closeIndex < 0 || text[closeIndex] !== '}') return undefined;
    if (text.substring(open, start).trimEnd().endsWith('.')) return undefined;
    return text.substring(start, end);
}

export interface TemplateTarget extends Target {
    file: string;
    offset: number;
}

/** A name that an enclosing tag declares with for:item, for:index, iterator:name or lwc:slot-data. */
function loopVariable(text: string, offset: number, name: string): number | undefined {
    const tags = parseHtmlTags(text);
    function findTag(list: HtmlTag[]): { tag: HtmlTag | null; attribute: string } {
        for (const tag of list) {
            if (offset >= tag.start && offset <= tag.end) {
                for (const attr of tag.attributes) {
                    if (offset >= attr.nameOffset && offset <= attr.nameOffset + attr.value.length + attr.name.length + 2) {
                        return { tag, attribute: attr.name };
                    }
                }
                const inner = findTag(tag.children);
                if (inner.tag) return inner;
                return { tag, attribute: '' };
            }
        }
        return { tag: null, attribute: '' };
    }
    let { tag, attribute } = findTag(tags);
    if (!tag) return undefined;
    // The list itself, as in for:each={rows}, is read outside the loop
    if (attribute === 'for:each' || attribute.toLowerCase().startsWith('iterator:')) tag = tagParent(tags, tag);
    for (let scope = tag; scope; scope = tagParent(tags, scope)) {
        for (const declared of scope.attributes) {
            if (VARIABLE_DIRECTIVES.has(declared.name) && declared.value === name) return declared.valueOffset;
            if (declared.name.toLowerCase() === `iterator:${name}`.toLowerCase()) return declared.nameOffset;
        }
    }
    return undefined;
}

function tagParent(roots: HtmlTag[], target: HtmlTag): HtmlTag | null {
    function search(list: HtmlTag[], parent: HtmlTag | null): HtmlTag | null {
        for (const tag of list) {
            if (tag === target) return parent;
            const found = search(tag.children, tag);
            if (found !== null || tag.children.includes(target)) return found ?? tag;
        }
        return null;
    }
    return search(roots, null);
}

/** Finds the component's script: a component can have several templates, but its class is named after the folder. */
function componentScript(template: string): string | undefined {
    const folder = path.dirname(template);
    for (const base of [path.basename(template, '.html'), path.basename(folder)]) {
        for (const ext of ['.js', '.ts']) {
            const file = path.join(folder, base + ext);
            if (fs.existsSync(file)) return file;
        }
    }
    return undefined;
}

export class LwcResolver {
    /** Resolve a name in an LWC template to its declaration in the component script or a loop directive. */
    static resolve(templateFile: string, offset: number): TemplateTarget | undefined {
        const text = documentText(templateFile);
        if (!text) return undefined;
        const name = rootNameAt(text, offset);
        if (!name) return undefined;
        const loop = loopVariable(text, offset, name);
        if (loop !== undefined) return { file: templateFile, offset: loop };
        return this.componentMember(templateFile, name);
    }

    /** True when an {expression} in [template] reads [name] from the component, not from a loop variable. */
    static readsMember(templateText: string, name: string): boolean {
        let from = 0;
        while (true) {
            const offset = templateText.indexOf(name, from);
            if (offset < 0) return false;
            from = offset + name.length;
            if (rootNameAt(templateText, offset) !== name) continue;
            if (loopVariable(templateText, offset, name) !== undefined) continue;
            // Comments are not expressions
            const before = templateText.lastIndexOf('<!--', offset);
            if (before >= 0 && templateText.indexOf('-->', before) > offset) continue;
            return true;
        }
    }

    static componentMember(templateFile: string, name: string): TemplateTarget | undefined {
        const script = componentScript(templateFile);
        if (!script) return undefined;
        const source = documentText(script);
        if (!source) return undefined;
        const offset = new LwcScript(source).find(name);
        return offset !== undefined ? { file: script, offset } : undefined;
    }
}

export const LWC_SCRIPT_EXTENSIONS = ['.js', '.ts'];

export class LwcModules {
    private static readonly MAX_DEPTH = 8;

    /** The script of c/[name], preferring the lwc folder that [from] is in. */
    static component(from: string, name: string): string[] {
        let dir = path.dirname(from);
        while (true) {
            if (path.basename(dir) === 'lwc') {
                const folder = path.join(dir, name);
                for (const ext of LWC_SCRIPT_EXTENSIONS) {
                    const candidate = path.join(folder, name + ext);
                    if (fs.existsSync(candidate)) return [candidate];
                }
                break;
            }
            const parent = path.dirname(dir);
            if (parent === dir) break;
            dir = parent;
        }
        const root = workspaceRoot();
        if (!root) return [];
        // A project can have several package folders, each with its own lwc folder
        return walkFiles(root)
            .filter(f => LWC_SCRIPT_EXTENSIONS.some(ext => path.basename(f) === name + ext)
                && path.basename(path.dirname(f)) === name
                && path.basename(path.dirname(path.dirname(f))) === 'lwc'
                && !f.split(path.sep).some(part => ['.sfdx', '.sf', '.history'].includes(part)));
    }

    /** Where [name], imported by [from] out of [source], is defined. Follows names that a module passes on. */
    static definition(from: string, source: string, name: string, depth = 0): TemplateTarget | undefined {
        if (depth > this.MAX_DEPTH) return undefined;
        for (const module of this.scripts(from, source)) {
            const text = readText(module);
            if (!text) continue;
            const script = new LwcScript(text);
            const exported = script.exportedDeclaration(name);
            if (exported !== undefined) return { file: module, offset: exported };

            for (const list of script.exports) {
                const item = list.names.find(n => n.local === name);
                if (!item) continue;
                const original = list.source
                    ? this.definition(module, list.source, item.name, depth + 1)
                    : (() => {
                        const decl = script.declaration(item.name);
                        if (decl !== undefined) return { file: module, offset: decl };
                        for (const statement of script.imports) {
                            const imported = statement.names.find(n => n.local === item.name);
                            if (imported) return this.definition(module, statement.source, imported.name, depth + 1);
                        }
                        return undefined;
                    })();
                return original ?? { file: module, offset: item.offset };
            }
            for (const reexport of script.exportAll) {
                const found = this.definition(module, reexport, name, depth + 1);
                if (found) return found;
            }
        }
        return undefined;
    }

    private static scripts(from: string, source: string): string[] {
        if (source.startsWith('c/')) return this.component(from, source.substring(2));
        if (!source.startsWith('.')) return [];
        const base = path.join(path.dirname(from), source);
        for (const ext of ['', ...LWC_SCRIPT_EXTENSIONS]) {
            const candidate = base + ext;
            if (fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()) return [candidate];
        }
        return [];
    }
}

/** Finds a name at [offset] in a component script via import statements. */
export function importedDefinition(file: string, offset: number, name: string): TemplateTarget | undefined {
    const text = documentText(file);
    if (!text || !text.includes('c/')) return undefined;
    const script = new LwcScript(text);
    for (const statement of script.imports) {
        if (!statement.source.startsWith('c/')) continue;
        const imported: ImportedName | undefined = statement.names.find(n => offset === n.offset || offset === n.localOffset)
            ?? statement.names.find(n => n.local === name && !script.isProperty(offset));
        if (imported) return LwcModules.definition(file, statement.source, imported.name);
    }
    return undefined;
}

/** All names in `import { ... } from "c/..."` in a component's script. */
export function importedNames(file: string): NameList[] {
    const text = documentText(file);
    if (!text) return [];
    return new LwcScript(text).imports.filter(s => s.source.startsWith('c/'));
}

/** Definition from a @salesforce/apex or @salesforce/schema import path. */
export function salesforceImportTargets(file: string, source: string, resolver: ApexResolver): Target[] {
    const match = /['"]?@salesforce\/(apex|apexContinuation|schema)\/([\w.]+)['"]?/.exec(source);
    if (!match) return [];
    const parts = match[2].split('.');
    if (match[1] === 'schema') return resolver.schema(parts);
    if (parts.length > 1) return resolver.methods(parts[parts.length - 2], parts[parts.length - 1]);
    return [];
}

export function isSalesforceImport(source: string): boolean {
    return /['"]?@salesforce\/(apex|apexContinuation|schema)\/([\w.]+)['"]?/.test(source);
}

export function isModuleImport(source: string): boolean {
    return /['"]?c\/(\w+)['"]?/.test(source);
}

export function isSalesforceImportSource(source: string): boolean {
    return /^@salesforce\/(apex|apexContinuation|schema)\//.test(source);
}

/** Resolve an identifier that refers to a @salesforce/apex or @salesforce/schema import. */
export function importedSalesforceTargets(file: string, offset: number, word: string, resolver: ApexResolver): Target[] {
    const text = documentText(file);
    if (!text) return [];
    const script = new LwcScript(text);
    for (const statement of script.imports) {
        if (!isSalesforceImportSource(statement.source)) continue;

        const named = statement.names.find(n => offset === n.offset || offset === n.localOffset)
            ?? statement.names.find(n => n.local === word && !script.isProperty(offset));
        if (named) return salesforceImportTargets(file, statement.source, resolver);

        // Default import: `import localName from '@salesforce/apex/Class.method'`
        // (named imports are captured by LwcScript; default imports are not.)
        const stmtText = text.substring(statement.range[0], Math.min(text.length, statement.range[1] + 200));
        const def = /^\s*import\s+(?:type\s+)?([\w$]+)\s*,?\s*from\b/.exec(stmtText);
        if (def) {
            const localStart = statement.range[0] + stmtText.indexOf(def[1], 'import'.length);
            const localEnd = localStart + def[1].length;
            const onDefaultIdent = offset >= localStart && offset <= localEnd;
            const onDefaultUsage = def[1] === word && !script.isProperty(offset);
            if (onDefaultIdent || onDefaultUsage) {
                return salesforceImportTargets(file, statement.source, resolver);
            }
        }
    }
    return [];
}

/** True when [file] is a JS/TS script inside an lwc folder. */
export function isLwcScript(file: string): boolean {
    return isLwcTemplate(file) || (file.split(path.sep).join('/').includes('/lwc/') && LWC_SCRIPT_EXTENSIONS.includes(path.extname(file).toLowerCase()));
}

/** Returns the string literal token at [offset] in [text], if any. */
export function stringAt(text: string, offset: number): { value: string; start: number; end: number } | undefined {
    const re = /('[^'\n]*'|"[^"\n]*")/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        if (offset >= m.index && offset <= m.index + m[0].length) {
            return { value: m[1].slice(1, -1), start: m.index, end: m.index + m[0].length };
        }
    }
    return undefined;
}

/** Returns the word at [offset] in [text], if any. */
export function wordAt(text: string, offset: number): { word: string; start: number; end: number } | undefined {
    if (offset < 0 || offset > text.length) return undefined;
    let start = offset;
    let end = offset;
    while (start > 0 && /[\w$]/.test(text[start - 1])) start--;
    while (end < text.length && /[\w$]/.test(text[end])) end++;
    if (start === end) return undefined;
    return { word: text.substring(start, end), start, end };
}

export async function showTargets(targets: Target[]): Promise<void> {
    if (targets.length === 0) return;
    if (targets.length === 1) {
        const uri = vscode.Uri.file(targets[0].file);
        const doc = await vscode.workspace.openTextDocument(uri);
        const editor = await vscode.window.showTextDocument(doc);
        const pos = doc.positionAt(targets[0].offset);
        editor.selection = new vscode.Selection(pos, pos);
        editor.revealRange(new vscode.Range(pos, pos));
        return;
    }
    const items = targets.map((t, i) => ({
        label: t.label ?? path.basename(t.file),
        description: t.location ?? path.basename(t.file),
        index: i,
    }));
    const choice = await vscode.window.showQuickPick(items, { title: 'Go to Declaration', matchOnDescription: true });
    if (!choice) return;
    const target = targets[choice.index];
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target.file));
    const editor = await vscode.window.showTextDocument(doc);
    const pos = doc.positionAt(target.offset);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos));
}
