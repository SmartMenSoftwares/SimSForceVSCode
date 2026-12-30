// Port of ApexResolver.kt: project-wide Apex outline index, type/member resolution and metadata lookups.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { ApexOutline, Declaration, Kind } from './outline';
import { ApexWords } from './lexer';
import { ApexStandardLibrary } from './standardLibrary';

const MAX_DEPTH = 12;
const TOOL_FOLDERS = ['.sfdx', '.sf', '.history'];
const APEX_EXTENSIONS = new Set(['cls', 'trigger', 'apex', 'soql']);

export interface ApexFileInfo {
    file: string;
    text: string;
    isQuery: boolean;
    outline: ApexOutline;
}

export interface ClassRef {
    info: ApexFileInfo;
    declaration: Declaration;
}

export interface Found {
    info: ApexFileInfo;
    declaration: Declaration;
}

export interface Target {
    file: string;
    offset: number;
    /** Optional display label for quick pick when several targets exist. */
    label?: string;
    location?: string;
}

interface TypeRef {
    name: string;
    info: ApexFileInfo;
    index: number;
}

function isToolPath(file: string): boolean {
    return TOOL_FOLDERS.some(folder => file.split(/[\\/]/).includes(folder));
}

/** Only tool copies inside .sfdx/tools (StandardApexLibrary) are indexed for built-in classes. */
function shouldWalk(dir: string): boolean {
    const base = path.basename(dir);
    if (!base.startsWith('.')) return true;
    if (base !== '.sfdx') return false;
    const parts = dir.split(/[\\/]/);
    const index = parts.lastIndexOf('.sfdx');
    return parts[index + 1] === 'tools';
}

function textOf(file: string): string | undefined {
    const uri = vscode.Uri.file(file);
    const open = vscode.workspace.textDocuments.find(d => d.uri.fsPath === uri.fsPath);
    if (open) return open.getText();
    try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; }
}

export class ApexResolver {
    readonly standardLibrary: ApexStandardLibrary;
    private fileCache = new Map<string, ApexFileInfo>();
    private allFilesCache?: ApexFileInfo[];
    private namesCache?: Map<string, string[]>;

    constructor(extensionPath: string) {
        this.standardLibrary = new ApexStandardLibrary(extensionPath);
    }

    clearCache(): void {
        this.fileCache.clear();
        this.allFilesCache = undefined;
        this.namesCache = undefined;
    }

    /** Cached outline for a file, including unsaved editor text. */
    outline(file: string, text?: string): ApexFileInfo | undefined {
        const current = text ?? textOf(file);
        if (current === undefined) return undefined;
        const cached = this.fileCache.get(file);
        if (cached && cached.text === current) return cached;
        const isQuery = path.extname(file).toLowerCase() === '.soql';
        const info: ApexFileInfo = { file, text: current, isQuery, outline: new ApexOutline(current, isQuery) };
        this.fileCache.set(file, info);
        return info;
    }

    private roots(): string[] {
        return (vscode.workspace.workspaceFolders ?? []).map(f => f.uri.fsPath);
    }

    /** All Apex/SOQL files in the workspace, skipping tool folders. */
    allFiles(): ApexFileInfo[] {
        if (this.allFilesCache) return this.allFilesCache;
        const out: ApexFileInfo[] = [];
        for (const root of this.roots()) this.walkApex(root, out);
        this.allFilesCache = out;
        return out;
    }

    private walkApex(dir: string, out: ApexFileInfo[]): void {
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (shouldWalk(full)) this.walkApex(full, out);
            }
            else if (entry.isFile() && APEX_EXTENSIONS.has(entry.name.split('.').pop()!.toLowerCase())) {
                const info = this.outline(full);
                if (info) out.push(info);
            }
        }
    }

    /** All file paths below the workspace roots, indexed by base name (case-insensitive). */
    private byName(): Map<string, string[]> {
        if (this.namesCache) return this.namesCache;
        const map = new Map<string, string[]>();
        for (const root of this.roots()) this.walkNames(root, map);
        this.namesCache = map;
        return map;
    }

    private walkNames(dir: string, map: Map<string, string[]>): void {
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (shouldWalk(full)) this.walkNames(full, map);
            }
            else if (entry.isFile()) {
                const key = entry.name.toLowerCase();
                if (!map.has(key)) map.set(key, []);
                map.get(key)!.push(full);
            }
        }
    }

    private findNamed(name: string, accept: (file: string) => boolean = () => true): string[] {
        return (this.byName().get(name.toLowerCase()) ?? []).filter(accept);
    }

    /** Classes declared in project source files (ignoring tool folders). */
    projectClasses(): ClassRef[] {
        return this.allFiles().filter(f => !isToolPath(f.file)).flatMap(info =>
            info.outline.classes.filter(d => d.owner === null).map(declaration => ({ info, declaration })));
    }

    /** Built-in Salesforce classes from .sfdx/tools/.../StandardApexLibrary, newest API first. */
    standardClasses(): ClassRef[] {
        const groups = new Map<string, string[]>();
        for (const info of this.allFiles()) {
            const idx = info.file.toLowerCase().indexOf('/standardapexlibrary/');
            if (idx < 0) continue;
            const rest = info.file.substring(idx + '/standardapexlibrary/'.length);
            const slash = rest.indexOf('/');
            const namespace = slash >= 0 ? rest.substring(0, slash) : '';
            const name = path.basename(info.file).split('.')[0];
            const key = `${namespace.toLowerCase()}/${name.toLowerCase()}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key)!.push(info.file);
        }
        const out: ClassRef[] = [];
        for (const [key, files] of groups) {
            const name = key.substring(key.indexOf('/') + 1);
            const found = this.classIn(files, name);
            if (found) out.push(found);
        }
        return out;
    }

    /** Members of a class, including inherited ones, with overrides kept nearest to the receiver. */
    allMembers(owner: ClassRef): Found[] {
        const result: Found[] = [];
        let current: ClassRef | null = owner;
        for (let depth = 0; depth < MAX_DEPTH && current !== null; depth++) {
            result.push(...current.info.outline.membersOf(current.declaration).map(declaration => ({ info: current!.info, declaration })));
            current = this.parentOf(current);
        }
        return result;
    }

    receiverClassFrom(info: ApexFileInfo, end: number): ClassRef | null {
        return this.receiverClass(info, end, 0);
    }

    typeNameAt(info: ApexFileInfo, end: number): string | null {
        return this.expressionType(info, end, 0)?.name.split('<')[0] ?? null;
    }

    enclosingClasses(info: ApexFileInfo, index: number): ClassRef[] {
        const out: ClassRef[] = [];
        let d = info.outline.classAround(index);
        while (d) {
            out.push({ info, declaration: d });
            d = d.owner;
        }
        return out;
    }

    /** Resolves the word at [offset] in [file] to declaration locations. */
    resolve(file: string, offset: number): Target[] {
        const info = this.outline(file);
        if (!info) return [];
        const outline = info.outline;
        const index = outline.indexAt(offset);
        const token = outline.tokens[index];
        if (!token || ['OPERATOR', 'STRING', 'NUMBER', 'ANNOTATION', 'BAD_CHARACTER'].includes(token.type)) return [];
        const afterDot = outline.text(index - 1) === '.';
        if (!afterDot && ['KEYWORD', 'CONTROL', 'LITERAL'].includes(token.type)) return [];

        // Clicking a declaration itself: stay there
        if (outline.declarations.some(d => d.index === index)) {
            return [{ file, offset: token.offset }];
        }
        if (token.type === 'CUSTOM_FIELD') return this.resolveCustomName(info, index);

        // Plain words in a SOQL query are standard fields or objects; only :bound values are Apex
        if (outline.inQuery(index) && outline.text(outline.startOfChain(index) - 1) !== ':') {
            if (outline.text(index - 1)?.toLowerCase() === 'from') {
                return this.objectFiles(token.text).map(f => ({ file: f, offset: 0, label: path.basename(f) }));
            }
            return [];
        }

        const found = this.resolveName(info, index, 0);
        if (found.length > 0) {
            return found.map(f => ({
                file: f.info.file,
                offset: f.info.outline.tokens[f.declaration.index].offset,
                label: this.presentable(f),
                location: path.basename(f.info.file),
            }));
        }
        if (!afterDot && outline.text(index + 1) !== '(') {
            return this.objectFiles(token.text).map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        }
        return [];
    }

    private presentable(f: Found): string {
        const { info, declaration } = f;
        const outline = info.outline;
        const idx = declaration.index;
        if (outline.text(idx + 1) === '(') {
            const close = outline.partnerOf(idx + 1);
            if (close >= 0) {
                return info.text.substring(outline.tokens[idx].offset, outline.tokens[close].end).replace(/\s+/g, ' ');
            }
        }
        return declaration.name;
    }

    /** Methods called [method] in the project's class [className], for @salesforce/apex/Class.method. */
    methods(className: string, method: string): Target[] {
        const owner = this.classIn(this.findNamed(`${className}.cls`, f => !isToolPath(f)), className);
        if (!owner) return [];
        return this.members(owner, method)
            .filter(f => f.declaration.kind === 'METHOD')
            .map(f => ({ file: f.info.file, offset: f.info.outline.tokens[f.declaration.index].offset, label: this.presentable(f) }));
    }

    /** Metadata file for @salesforce/schema/Object, Object.Field or Object.Lookup__r.Field. */
    schema(pathParts: string[]): Target[] {
        if (pathParts.length === 1) return this.objectFiles(pathParts[0]).map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        const fields = this.findNamed(`${pathParts[pathParts.length - 1]}.field-meta.xml`, f => !isToolPath(f));
        const result = pathParts.length > 2 ? fields
            : fields.filter(f => path.basename(path.dirname(path.dirname(f))).toLowerCase() === pathParts[0].toLowerCase());
        if (result.length > 0) return result.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        return this.objectFiles(pathParts[0]).map(f => ({ file: f, offset: 0, label: path.basename(f) }));
    }

    private resolveName(info: ApexFileInfo, index: number, depth: number): Found[] {
        if (depth > MAX_DEPTH) return [];
        const outline = info.outline;
        const name = outline.text(index);
        if (!name) return [];
        const isCall = outline.text(index + 1) === '(';
        const chainStart = outline.startOfChain(index);

        if (outline.text(chainStart - 1)?.toLowerCase() === 'new' && outline.text(chainStart - 2) !== '.') {
            let typeName = '';
            for (let i = chainStart; i <= index; i++) typeName += outline.text(i) ?? '';
            const type = this.findClass({ name: typeName, info, index });
            if (!type) return [];
            const constructors = this.members(type, name).filter(f => f.declaration.kind === 'CONSTRUCTOR');
            if (isCall && constructors.length > 0) return this.byArgumentCount(constructors, outline, index);
            return [{ info: type.info, declaration: type.declaration }];
        }

        if (outline.text(index - 1) === '.') {
            const receiver = this.receiverClass(info, index - 2, depth + 1);
            const member = receiver ? this.pickMember(this.members(receiver, name), isCall, outline, index) : [];
            if (member.length > 0 || isCall) return member;
            let typeName = '';
            for (let i = chainStart; i <= index; i++) typeName += outline.text(i) ?? '';
            const type = this.findClass({ name: typeName, info, index });
            return type ? [{ info: type.info, declaration: type.declaration }] : [];
        }

        if (isCall) {
            for (const owner of this.enclosingClasses(info, index)) {
                const methods = this.pickMember(this.members(owner, name), true, outline, index);
                if (methods.length > 0) return methods;
            }
            return [];
        }

        const variable = this.findVariable(info, index, name);
        if (variable && variable.declaration.name === name) return [variable];
        const type = this.findClass({ name, info, index });
        return type ? [{ info: type.info, declaration: type.declaration }] : variable ? [variable] : [];
    }

    private findVariable(info: ApexFileInfo, index: number, name: string): Found | null {
        const local = info.outline.localAt(index, name);
        if (local) return { info, declaration: local };
        for (const owner of this.enclosingClasses(info, index)) {
            const field = this.members(owner, name).find(f => f.declaration.kind === 'VARIABLE');
            if (field) return field;
        }
        return null;
    }

    private pickMember(members: Found[], isCall: boolean, outline: ApexOutline, index: number): Found[] {
        if (isCall) return this.byArgumentCount(members.filter(f => f.declaration.kind === 'METHOD'), outline, index);
        return members.filter(f => f.declaration.kind === 'VARIABLE' || f.declaration.kind === 'CLASS').slice(0, 1);
    }

    private byArgumentCount(overloads: Found[], outline: ApexOutline, index: number): Found[] {
        const count = outline.argumentCount(index + 1);
        const exact = overloads.filter(f => f.declaration.parameterCount === count);
        return exact.length > 0 ? exact : overloads;
    }

    private receiverClass(info: ApexFileInfo, end: number, depth: number): ClassRef | null {
        const outline = info.outline;
        const token = outline.tokens[end];
        if (!token) return null;
        const enclosing = this.enclosingClasses(info, end)[0] ?? null;
        if (token.text.toLowerCase() === 'this') return enclosing;
        if (token.text.toLowerCase() === 'super') return enclosing ? this.parentOf(enclosing) : null;
        if (isWordish(token.type)) {
            const cls = this.resolveName(info, end, depth).find(f => f.declaration.kind === 'CLASS');
            if (cls) return { info: cls.info, declaration: cls.declaration };
        }
        const type = this.expressionType(info, end, depth);
        return type ? this.findClass(type) : null;
    }

    private expressionType(info: ApexFileInfo, end: number, depth: number): TypeRef | null {
        if (depth > MAX_DEPTH) return null;
        const outline = info.outline;
        const token = outline.tokens[end];
        if (!token) return null;
        if (isWordish(token.type)) {
            const found = this.resolveName(info, end, depth + 1)[0];
            return found ? this.typeOf(found) : null;
        }
        if (token.text === ']') {
            const inner = this.expressionType(info, outline.partnerOf(end) - 1, depth + 1);
            return inner ? this.elementType(inner) : null;
        }
        if (token.text === ')') {
            const name = outline.partnerOf(end) - 1;
            const nameToken = outline.tokens[name];
            if (!nameToken || !isWordish(nameToken.type)) return null;
            if (nameToken.text.toLowerCase() === 'get' && outline.text(name - 1) === '.') {
                const inner = this.expressionType(info, name - 2, depth + 1);
                if (inner) {
                    const element = this.elementType(inner);
                    if (element) return element;
                }
            }
            const method = this.resolveName(info, name, depth + 1)[0];
            return method ? this.typeOf(method) : null;
        }
        return null;
    }

    private typeOf(found: Found): TypeRef | null {
        if (found.declaration.kind === 'CLASS' || found.declaration.kind === 'CONSTRUCTOR') {
            return { name: found.declaration.name, info: found.info, index: found.declaration.index };
        }
        return found.declaration.type ? { name: found.declaration.type, info: found.info, index: found.declaration.index } : null;
    }

    private elementType(type: TypeRef): TypeRef | null {
        if (type.name.endsWith('[]')) return { ...type, name: type.name.slice(0, -2) };
        const start = type.name.indexOf('<');
        if (start < 0) return null;
        let args = type.name.substring(start + 1, type.name.length - 1);
        if (type.name.toLowerCase().startsWith('map<')) args = args.substring(args.indexOf(',') + 1);
        return { ...type, name: args.trim() };
    }

    private findClass(type: TypeRef): ClassRef | null {
        if (type.name.endsWith('[]')) return null;
        const parts = type.name.split('<')[0].split('.');
        if (parts.length === 0) return null;
        let current: ClassRef | null = null;
        for (const outer of this.enclosingClasses(type.info, type.index)) {
            if (outer.declaration.name.toLowerCase() === parts[0].toLowerCase()) { current = outer; break; }
            current = this.innerClass(outer, parts[0]);
            if (current) break;
        }
        if (!current) current = this.classIn(this.findNamed(`${parts[0]}.cls`, f => !isToolPath(f)), parts[0])
            ?? this.classIn(this.findNamed(`${parts[0]}.cls`, f => f.includes('/StandardApexLibrary/')), parts[0]);
        for (const part of parts.slice(1)) current = current ? this.innerClass(current, part) : null;
        if (current) return current;
        if (parts.length === 1) return this.classIn(this.findNamed(`${parts[0]}.cls`, f => f.includes('/StandardApexLibrary/Schema/')), parts[0]);
        if (parts.length === 2) return this.classIn(this.findNamed(`${parts[1]}.cls`, f => f.toLowerCase().includes(`/standardapexlibrary/${parts[0].toLowerCase()}/`)), parts[1]);
        return null;
    }

    private innerClass(outer: ClassRef, name: string): ClassRef | null {
        const found = this.members(outer, name).find(f => f.declaration.kind === 'CLASS');
        return found ? { info: found.info, declaration: found.declaration } : null;
    }

    private classIn(files: string[], name: string): ClassRef | null {
        for (const file of [...files].sort((a, b) => b.localeCompare(a))) {
            const info = this.outline(file);
            if (!info) continue;
            const decl = info.outline.classes.find(d => d.owner === null && d.name.toLowerCase() === name.toLowerCase());
            if (decl) return { info, declaration: decl };
        }
        return null;
    }

    private members(owner: ClassRef, name: string): Found[] {
        let current: ClassRef | null = owner;
        for (let depth = 0; depth < MAX_DEPTH && current !== null; depth++) {
            const matches = current.info.outline.membersOf(current.declaration)
                .filter(d => d.name.toLowerCase() === name.toLowerCase())
                .map(declaration => ({ info: current!.info, declaration }));
            if (matches.length > 0) return matches;
            current = this.parentOf(current);
        }
        return [];
    }

    private parentOf(ref: ClassRef): ClassRef | null {
        const parent = ref.declaration.type;
        if (!parent) return null;
        const found = this.findClass({ name: parent, info: ref.info, index: ref.declaration.index });
        return found && found.declaration !== ref.declaration ? found : null;
    }

    private resolveCustomName(info: ApexFileInfo, index: number): Target[] {
        const outline = info.outline;
        const afterDot = outline.text(index - 1) === '.';
        const name = outline.text(index)!.replace(/__r$/i, '__c');

        if (!afterDot) {
            const objects = this.objectFiles(name);
            if (objects.length > 0) return objects.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
            const records = this.customMetadataRecords(name);
            if (records.length > 0) return records.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        }

        const fields = this.findNamed(`${name}.field-meta.xml`, f => !isToolPath(f));
        const owner = afterDot ? this.receiverObject(info, index - 2)
            : outline.inQuery(index) ? outline.queriedObject(index)
            : outline.text(index + 1) === '=' ? this.constructedObject(outline, index)
            : null;
        const fieldMatches = fields.filter(f => owner === null
            || path.basename(path.dirname(path.dirname(f))).toLowerCase() === owner.toLowerCase());
        if (fieldMatches.length > 0) return fieldMatches.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        if (afterDot) {
            const objects = this.objectFiles(name);
            if (objects.length > 0) return objects.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
            const records = this.customMetadataRecords(name);
            if (records.length > 0) return records.map(f => ({ file: f, offset: 0, label: path.basename(f) }));
        }
        const fallback = this.objectFiles(name);
        return (fallback.length > 0 ? fallback : this.customMetadataRecords(name))
            .map(f => ({ file: f, offset: 0, label: path.basename(f) }));
    }

    private receiverObject(info: ApexFileInfo, end: number): string | null {
        const outline = info.outline;
        const token = outline.tokens[end];
        if (!token) return null;
        if (token.type === 'CUSTOM_FIELD') {
            if (outline.text(end - 1) === '.' || token.text.toLowerCase().endsWith('__r')) return null;
            return token.text;
        }
        const type = this.expressionType(info, end, 0)?.name;
        return type && !type.includes('<') && !type.includes('[') && type.toLowerCase() !== 'sobject' ? type : null;
    }

    private constructedObject(outline: ApexOutline, index: number): string | null {
        let i = index;
        while (i >= 0) {
            const t = outline.text(i);
            if (t === ')' || t === ']' || t === '}') i = outline.partnerOf(i);
            else if (t === '(') return outline.text(i - 2)?.toLowerCase() === 'new' ? outline.text(i - 1) ?? null : null;
            else if (t === '{' || t === ';') return null;
            i--;
        }
        return null;
    }

    objectFiles(name: string): string[] {
        return this.findNamed(`${name}.object-meta.xml`, f => !isToolPath(f));
    }

    hasObjectMetadata(name: string): boolean {
        return this.objectFiles(name).length > 0;
    }

    fieldNames(objectName: string): string[] {
        const obj = this.objectFiles(objectName)[0];
        if (!obj) return [];
        const fieldsDir = path.join(path.dirname(obj), 'fields');
        let entries: string[];
        try { entries = fs.readdirSync(fieldsDir); } catch { return []; }
        return [...new Set(entries.filter(f => f.endsWith('.field-meta.xml')).map(f => f.replace(/\.field-meta\.xml$/, '')))].sort();
    }

    objectNames(): string[] {
        return [...new Set(this.byName().keys())]
            .filter(name => name.endsWith('.object-meta.xml'))
            .map(name => name.replace(/\.object-meta\.xml$/, ''))
            .sort((a, b) => a.localeCompare(b));
    }

    private customMetadataRecords(name: string): string[] {
        if (!name.toLowerCase().endsWith('__mdt')) return [];
        const out: string[] = [];
        for (const file of this.findNamed(`${name}.md-meta.xml`, f => !isToolPath(f))) out.push(file);
        const prefix = `${name}.`;
        for (const [base, files] of this.byName()) {
            if (!base.endsWith('.md-meta.xml')) continue;
            for (const file of files) {
                if (isToolPath(file)) continue;
                const parent = path.basename(path.dirname(file));
                if (parent.toLowerCase() === 'custommetadata' && path.basename(file).toLowerCase().startsWith(prefix.toLowerCase())) {
                    out.push(file);
                }
            }
        }
        return [...new Set(out)];
    }
}

function isWordish(type: string): boolean {
    return !['OPERATOR', 'STRING', 'NUMBER', 'ANNOTATION', 'BAD_CHARACTER'].includes(type);
}

export { ApexWords };
