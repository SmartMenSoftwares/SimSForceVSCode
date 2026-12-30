// Port of ApexCompletionContributor.kt
import * as vscode from 'vscode';
import { ApexWords } from './lexer';
import { ApexOutline, Declaration } from './outline';
import { ApexResolver, Found } from './resolver';

const TYPE_KEYWORDS = new Set(['new', 'extends', 'implements', 'instanceof']);
const EXPRESSION_BEFORE_BRACKET = new Set([')', ']', '}', 'this', 'super']);
const SOQL_PREFIX_WORDS = new Set(['return', '=', ':', ',', '(']);

const ANNOTATIONS = [
    'AuraEnabled', 'IsTest', 'RemoteAction', 'InvocableMethod', 'InvocableVariable',
    'TestVisible', 'TestSetup', 'future', 'RestResource', 'HttpGet', 'HttpPost',
    'HttpPut', 'HttpDelete', 'HttpPatch', 'NamespaceAccessible', 'Deprecated',
    'ReadOnly', 'SuppressWarnings',
];
const TRIGGER_MEMBERS: [string, string][] = [
    ['new', 'List<SObject>'], ['old', 'List<SObject>'],
    ['newMap', 'Map<Id, SObject>'], ['oldMap', 'Map<Id, SObject>'],
    ['size', 'Integer'], ['operationType', 'TriggerOperation'],
    ['isInsert', 'Boolean'], ['isUpdate', 'Boolean'], ['isDelete', 'Boolean'],
    ['isUndelete', 'Boolean'], ['isBefore', 'Boolean'], ['isAfter', 'Boolean'],
];

interface BuiltInMember { name: string; type: string; method: boolean }
const BUILTIN_MEMBERS: Record<string, BuiltInMember[]> = {
    string: [
        { name: 'length', type: 'Integer', method: true }, { name: 'isBlank', type: 'Boolean', method: true },
        { name: 'isEmpty', type: 'Boolean', method: true }, { name: 'contains', type: 'Boolean', method: true },
        { name: 'substring', type: 'String', method: true }, { name: 'split', type: 'List<String>', method: true },
        { name: 'toLowerCase', type: 'String', method: true }, { name: 'toUpperCase', type: 'String', method: true },
        { name: 'trim', type: 'String', method: true }, { name: 'startsWith', type: 'Boolean', method: true },
        { name: 'endsWith', type: 'Boolean', method: true }, { name: 'replace', type: 'String', method: true },
        { name: 'valueOf', type: 'String', method: true },
    ],
    integer: [{ name: 'valueOf', type: 'Integer', method: true }, { name: 'format', type: 'String', method: true }],
    long: [{ name: 'valueOf', type: 'Long', method: true }, { name: 'format', type: 'String', method: true }],
    decimal: [{ name: 'valueOf', type: 'Decimal', method: true }, { name: 'setScale', type: 'Decimal', method: true }, { name: 'intValue', type: 'Integer', method: true }],
    double: [{ name: 'valueOf', type: 'Double', method: true }],
    boolean: [{ name: 'valueOf', type: 'Boolean', method: true }],
    date: [
        { name: 'today', type: 'Date', method: true }, { name: 'valueOf', type: 'Date', method: true },
        { name: 'addDays', type: 'Date', method: true }, { name: 'addMonths', type: 'Date', method: true },
        { name: 'addYears', type: 'Date', method: true }, { name: 'day', type: 'Integer', method: true },
        { name: 'month', type: 'Integer', method: true }, { name: 'year', type: 'Integer', method: true },
    ],
    datetime: [
        { name: 'now', type: 'Datetime', method: true }, { name: 'valueOf', type: 'Datetime', method: true },
        { name: 'format', type: 'String', method: true }, { name: 'addDays', type: 'Datetime', method: true },
        { name: 'date', type: 'Date', method: true }, { name: 'time', type: 'Time', method: true },
    ],
    list: [
        { name: 'add', type: 'void', method: true }, { name: 'addAll', type: 'void', method: true },
        { name: 'clear', type: 'void', method: true }, { name: 'contains', type: 'Boolean', method: true },
        { name: 'get', type: 'Object', method: true }, { name: 'isEmpty', type: 'Boolean', method: true },
        { name: 'remove', type: 'Object', method: true }, { name: 'size', type: 'Integer', method: true },
        { name: 'sort', type: 'void', method: true },
    ],
    set: [
        { name: 'add', type: 'Boolean', method: true }, { name: 'addAll', type: 'Boolean', method: true },
        { name: 'clear', type: 'void', method: true }, { name: 'contains', type: 'Boolean', method: true },
        { name: 'containsAll', type: 'Boolean', method: true }, { name: 'isEmpty', type: 'Boolean', method: true },
        { name: 'remove', type: 'Boolean', method: true }, { name: 'removeAll', type: 'Boolean', method: true },
        { name: 'size', type: 'Integer', method: true },
    ],
    map: [
        { name: 'clear', type: 'void', method: true }, { name: 'containsKey', type: 'Boolean', method: true },
        { name: 'get', type: 'Object', method: true }, { name: 'isEmpty', type: 'Boolean', method: true },
        { name: 'keySet', type: 'Set<Object>', method: true }, { name: 'put', type: 'Object', method: true },
        { name: 'putAll', type: 'void', method: true }, { name: 'remove', type: 'Object', method: true },
        { name: 'size', type: 'Integer', method: true }, { name: 'values', type: 'List<Object>', method: true },
    ],
    system: [
        { name: 'debug', type: 'void', method: true }, { name: 'assertEquals', type: 'void', method: true },
        { name: 'assertNotEquals', type: 'void', method: true }, { name: 'assert', type: 'void', method: true },
        { name: 'now', type: 'Datetime', method: true }, { name: 'today', type: 'Date', method: true },
    ],
    database: [
        { name: 'query', type: 'List<SObject>', method: true }, { name: 'insert', type: 'Database.SaveResult', method: true },
        { name: 'update', type: 'Database.SaveResult', method: true }, { name: 'delete', type: 'Database.DeleteResult', method: true },
        { name: 'upsert', type: 'Database.UpsertResult', method: true }, { name: 'executeBatch', type: 'Id', method: true },
        { name: 'setSavepoint', type: 'Savepoint', method: true }, { name: 'rollback', type: 'void', method: true },
    ],
    schema: [
        { name: 'getGlobalDescribe', type: 'Map<String, SObjectType>', method: true },
        { name: 'describeSObjects', type: 'List<DescribeSObjectResult>', method: true },
    ],
    test: [
        { name: 'startTest', type: 'void', method: true }, { name: 'stopTest', type: 'void', method: true },
        { name: 'isRunningTest', type: 'Boolean', method: true }, { name: 'setMock', type: 'void', method: true },
    ],
    math: [
        { name: 'abs', type: 'Decimal', method: true }, { name: 'max', type: 'Decimal', method: true },
        { name: 'min', type: 'Decimal', method: true }, { name: 'round', type: 'Integer', method: true },
        { name: 'random', type: 'Double', method: true },
    ],
    limits: [
        { name: 'getQueries', type: 'Integer', method: true }, { name: 'getDmlStatements', type: 'Integer', method: true },
        { name: 'getHeapSize', type: 'Integer', method: true }, { name: 'getCpuTime', type: 'Integer', method: true },
    ],
    userinfo: [
        { name: 'getUserId', type: 'Id', method: true }, { name: 'getUserName', type: 'String', method: true },
        { name: 'getProfileId', type: 'Id', method: true }, { name: 'getOrganizationId', type: 'Id', method: true },
    ],
};

function capitalize(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

function kindIcon(kind: string, owner: Declaration | null): vscode.CompletionItemKind {
    if (kind === 'CLASS') return vscode.CompletionItemKind.Class;
    if (kind === 'METHOD' || kind === 'CONSTRUCTOR') return vscode.CompletionItemKind.Method;
    return owner === null ? vscode.CompletionItemKind.Variable : vscode.CompletionItemKind.Field;
}

export class ApexCompletionProvider implements vscode.CompletionItemProvider {
    constructor(private readonly resolver: ApexResolver) {}

    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] {
        const text = document.getText();
        const info = this.resolver.outline(document.uri.fsPath, text);
        if (!info) return [];
        const outline = info.outline;
        const offset = document.offsetAt(position);
        const at = outline.indexAt(offset);
        if (at >= 0 && (outline.tokens[at].type === 'STRING' || outline.tokens[at].type === 'LINE_COMMENT' || outline.tokens[at].type === 'BLOCK_COMMENT')) return [];
        const beforeCaret = text.substring(0, offset);
        const lineStart = beforeCaret.lastIndexOf('\n');
        if (beforeCaret.substring(lineStart + 1).includes('//') || beforeCaret.lastIndexOf('/*') > beforeCaret.lastIndexOf('*/')) return [];
        if (text[offset] === "'" && outline.tokens[at]?.type === 'STRING') return [];

        const before = this.tokenBefore(outline, offset);
        const context = before + 1;
        const items: vscode.CompletionItem[] = [];
        const added = new Set<string>();

        const add = (name: string, kind: vscode.CompletionItemKind = vscode.CompletionItemKind.Text,
                     type = '', method = false): void => {
            const key = name.toLowerCase();
            if (added.has(key)) return;
            added.add(key);
            const item = new vscode.CompletionItem(name, kind);
            if (type) item.detail = type;
            if (method) {
                item.insertText = new vscode.SnippetString(`${name}($0)`);
                item.detail = `${type} · method`;
            }
            items.push(item);
        };
        const addDeclaration = (d: Declaration): void =>
            add(d.name, kindIcon(d.kind, d.owner), d.type ?? '', d.kind === 'METHOD');
        const addMembers = (members: Found[]): void => {
            const seen = new Set<string>();
            for (const found of members) {
                const d = found.declaration;
                if (d.kind === 'CONSTRUCTOR') continue;
                const key = `${d.kind}|${d.name.toLowerCase()}|${d.parameterCount}`;
                if (seen.has(key)) continue;
                seen.add(key);
                addDeclaration(d);
            }
        };
        const addTypeNames = (): void => {
            for (const word of [...ApexWords.TYPES, ...ApexWords.COLLECTIONS, ...ApexWords.PLATFORM]) add(capitalize(word), vscode.CompletionItemKind.Class, 'type');
            for (const ref of this.resolver.enclosingClasses(info, context)) add(ref.declaration.name, vscode.CompletionItemKind.Class, 'inner class');
            for (const ref of [...this.resolver.projectClasses(), ...this.resolver.standardClasses()]) add(ref.declaration.name, vscode.CompletionItemKind.Class, 'class');
            for (const name of this.resolver.standardLibrary.allClassNames()) add(name, vscode.CompletionItemKind.Class, 'class');
            for (const name of this.resolver.objectNames()) add(name, vscode.CompletionItemKind.Class, 'SObject');
        };
        const addVisibleNames = (): void => {
            for (const d of outline.declarations) {
                if (d.kind === 'VARIABLE' && d.owner === null && context >= d.scope[0] && context <= d.scope[1]) addDeclaration(d);
            }
            for (const ref of this.resolver.enclosingClasses(info, context)) addMembers(this.resolver.allMembers(ref));
            for (const ref of [...this.resolver.projectClasses(), ...this.resolver.standardClasses()]) add(ref.declaration.name, vscode.CompletionItemKind.Class, 'class');
            for (const name of this.resolver.standardLibrary.allClassNames()) add(name, vscode.CompletionItemKind.Class, 'class');
            for (const name of this.resolver.objectNames()) add(name, vscode.CompletionItemKind.Class, 'SObject');
        };

        const memberDot = outline.text(before) === '.' ? before : before - 1;
        const tokenBeforeDot = outline.text(memberDot - 1);
        const afterDot = outline.text(memberDot) === '.' &&
            (outline.tokens[memberDot - 1]?.type !== undefined && this.isWordToken(outline.tokens[memberDot - 1].type)
                || tokenBeforeDot === ')' || tokenBeforeDot === ']');
        const inQuery = this.insideSoql(outline, before);
        const boundVariable = inQuery && outline.text(outline.startOfChain(before) - 1) === ':';
        const annotation = (before >= 0 && outline.tokens[before].type === 'ANNOTATION') || text[offset - 1] === '@';

        if (inQuery && !boundVariable) {
            for (const word of [...ApexWords.SOQL, ...ApexWords.QUERY_ONLY, ...ApexWords.QUERY_MODES]) {
                add(word.toUpperCase(), vscode.CompletionItemKind.Keyword, 'SOQL');
            }
            return items;
        }
        if (afterDot) {
            const receiverEnd = memberDot - 1;
            const receiver = this.resolver.receiverClassFrom(info, receiverEnd);
            if (receiver) addMembers(this.resolver.allMembers(receiver));
            const typeName = this.receiverTypeName(info, outline, receiverEnd, context);
            this.addBuiltInMembers(typeName, add);
            this.addSchemaFieldMembers(info, receiverEnd, typeName, add);
            if (!receiver && outline.text(receiverEnd)?.toLowerCase() === 'trigger') {
                for (const [name, type] of TRIGGER_MEMBERS) add(name, vscode.CompletionItemKind.Field, type);
            }
            return items;
        }
        if (annotation) {
            for (const name of ANNOTATIONS) add(name, vscode.CompletionItemKind.TypeParameter, 'annotation');
            return items;
        }
        if (this.isTypePosition(outline, before)) {
            addTypeNames();
            return items;
        }

        addVisibleNames();
        if (boundVariable) return items;
        for (const word of ApexWords.KEYWORDS) add(word, vscode.CompletionItemKind.Keyword, 'keyword');
        for (const word of ApexWords.CONTROL) add(word, vscode.CompletionItemKind.Keyword, 'keyword');
        for (const word of ApexWords.DML) add(word, vscode.CompletionItemKind.Keyword, 'DML');
        for (const word of ApexWords.LITERALS) add(word, vscode.CompletionItemKind.Value, 'literal');
        addTypeNames();
        return items;
    }

    private isWordToken(type: string): boolean {
        return !['OPERATOR', 'STRING', 'NUMBER', 'ANNOTATION', 'BAD_CHARACTER'].includes(type);
    }

    private insideSoql(outline: ApexOutline, index: number): boolean {
        if (outline.inQuery(index)) return true;
        let open = outline.bracketAround(index);
        while (open >= 0) {
            if (outline.text(open) === '[') {
                const prev = outline.text(open - 1);
                if (EXPRESSION_BEFORE_BRACKET.has(prev ?? '') ||
                    (prev !== undefined && /[A-Za-z0-9_]/.test(prev[0]) && !SOQL_PREFIX_WORDS.has(prev.toLowerCase()))) {
                    return false;
                }
                const prefix = (outline.text(open + 1) ?? '').toLowerCase();
                return 'select'.startsWith(prefix) || 'find'.startsWith(prefix);
            }
            open = outline.bracketAround(open);
        }
        return false;
    }

    private isTypePosition(outline: ApexOutline, before: number): boolean {
        const prev = outline.text(before)?.toLowerCase();
        if (!prev) return false;
        if (TYPE_KEYWORDS.has(prev)) return true;
        if (prev === '<') return this.isWordToken(outline.tokens[before - 1]?.type ?? '');
        if (prev === ',') {
            const around = outline.bracketAround(before);
            return around >= 0 && outline.text(around) === '<';
        }
        return false;
    }

    private tokenBefore(outline: ApexOutline, offset: number): number {
        const found = outline.indexAt(offset - 1);
        return found >= 0 ? found : -found - 2;
    }

    private receiverTypeName(info: ReturnType<ApexResolver['outline']>, outline: ApexOutline, receiverEnd: number, context: number): string | null {
        if (!info) return null;
        const resolved = this.resolver.typeNameAt(info, receiverEnd);
        if (resolved) return resolved.split('<')[0];
        const token = outline.tokens[receiverEnd];
        if (!token || !this.isWordToken(token.type)) return null;
        if (outline.text(receiverEnd - 1) === '.') return token.text;
        const local = outline.localAt(context, token.text);
        const field = outline.declarations.find(d => d.kind === 'VARIABLE' && d.name.toLowerCase() === token.text.toLowerCase()
            && context >= d.scope[0] && context <= d.scope[1]);
        return ((local?.type ?? field?.type ?? token.text).split('<')[0]);
    }

    private addBuiltInMembers(typeName: string | null, add: (name: string, kind: vscode.CompletionItemKind, type?: string, method?: boolean) => void): void {
        if (!typeName) return;
        const stubMembers = this.resolver.standardLibrary.members(typeName);
        if (stubMembers.length > 0) {
            for (const d of stubMembers) {
                if (d.kind === 'CONSTRUCTOR') continue;
                add(d.name, d.kind === 'METHOD' ? vscode.CompletionItemKind.Method : vscode.CompletionItemKind.Field,
                    d.type ?? '', d.kind === 'METHOD');
            }
            return;
        }
        const builtIn = BUILTIN_MEMBERS[typeName.toLowerCase()];
        if (!builtIn) return;
        for (const m of builtIn) add(m.name, m.method ? vscode.CompletionItemKind.Method : vscode.CompletionItemKind.Field, m.type, m.method);
    }

    private addSchemaFieldMembers(info: ReturnType<ApexResolver['outline']>, receiverEnd: number, typeName: string | null,
                                  add: (name: string, kind: vscode.CompletionItemKind, type?: string, method?: boolean) => void): void {
        if (!info) return;
        const outline = info.outline;
        const token = outline.tokens[receiverEnd];
        if (!token) return;
        const objectName = (() => {
            if (token.type === 'CUSTOM_FIELD' && outline.text(receiverEnd - 1) !== '.') return token.text;
            if (typeName && (/(__c|__mdt|__e|__x)$/i.test(typeName) || (typeName.toLowerCase() !== 'sobject' && this.resolver.hasObjectMetadata(typeName)))) return typeName;
            return null;
        })();
        if (!objectName) return;
        for (const field of this.resolver.fieldNames(objectName)) {
            add(field, vscode.CompletionItemKind.Field, objectName, false);
        }
    }
}
