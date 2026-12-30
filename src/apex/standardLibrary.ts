// Port of ApexStandardLibrary.kt: bundled standard Apex class stubs for offline completion.
import * as fs from 'fs';
import * as path from 'path';
import { ApexOutline, Declaration } from './outline';

interface Stub {
    outline: ApexOutline;
    declaration: Declaration;
}

export class ApexStandardLibrary {
    private readonly cache = new Map<string, Stub | null>();
    private readonly baseDir: string;
    private indexCache?: Map<string, string[]>;

    constructor(extensionPath: string) {
        this.baseDir = path.join(extensionPath, 'resources', 'standardApex');
    }

    /** Member declarations of a built-in class, including inherited ones, or empty if unknown. */
    members(typeName: string): Declaration[] {
        const result: Declaration[] = [];
        const seen = new Set<string>();
        let current: string | null = typeName;
        while (current !== null) {
            const base = current.split('<')[0].toLowerCase();
            if (seen.has(base)) break;
            seen.add(base);
            const stub = this.find(current);
            if (!stub) break;
            result.push(...stub.outline.membersOf(stub.declaration));
            current = stub.declaration.type;
        }
        return result;
    }

    classNames(namespace: string): string[] {
        return this.index().get(namespace.toLowerCase()) ?? [];
    }

    allClassNames(): string[] {
        return [...new Set([...this.index().values()].flat())];
    }

    hasType(typeName: string): boolean {
        return this.find(typeName) !== null;
    }

    private find(typeName: string): Stub | null {
        const parts = typeName.split('<')[0].split('.').filter(p => p.length > 0);
        if (parts.length === 0) return null;
        const key = parts.join('.').toLowerCase();
        if (this.cache.has(key)) return this.cache.get(key)!;
        let value: Stub | null = null;
        if (parts.length === 1) value = this.load('System', parts[0]) ?? this.loadAnyNamespace(parts[0]);
        else if (parts.length === 2) value = this.load(parts[0], parts[1]) ?? this.load('System', parts[1]);
        this.cache.set(key, value);
        return value;
    }

    private load(namespace: string, name: string): Stub | null {
        const file = path.join(this.baseDir, namespace, `${name}.cls`);
        let text: string;
        try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
        const outline = new ApexOutline(text);
        const declaration = outline.classes.find(d => d.owner === null && d.name.toLowerCase() === name.toLowerCase());
        return declaration ? { outline, declaration } : null;
    }

    private loadAnyNamespace(name: string): Stub | null {
        for (const ns of this.index().keys()) {
            const stub = this.load(ns.charAt(0).toUpperCase() + ns.slice(1), name);
            if (stub) return stub;
        }
        for (const ns of ['System', 'Schema', 'Database', 'ApexPages', 'Messaging', 'ConnectApi']) {
            const stub = this.load(ns, name);
            if (stub) return stub;
        }
        return null;
    }

    private index(): Map<string, string[]> {
        if (this.indexCache) return this.indexCache;
        const map = new Map<string, string[]>();
        let text = '';
        try { text = fs.readFileSync(path.join(this.baseDir, 'index.txt'), 'utf8'); } catch { /* no stubs */ }
        for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const slash = trimmed.indexOf('/');
            const [ns, name] = slash >= 0 ? [trimmed.substring(0, slash), trimmed.substring(slash + 1)] : ['System', trimmed];
            const key = ns.toLowerCase();
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push(name);
        }
        this.indexCache = map;
        return map;
    }
}
