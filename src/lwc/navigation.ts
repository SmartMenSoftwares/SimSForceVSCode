// Port of LwcGotoDeclarationHandler and LwcImportGotoDeclarationHandler.
import * as vscode from 'vscode';
import { ApexResolver } from '../apex/resolver';
import {
    importedDefinition, importedSalesforceTargets, isLwcScript, isLwcTemplate, isModuleImport, isSalesforceImport,
    LwcModules, LwcResolver, salesforceImportTargets, stringAt, wordAt,
} from './template';

export class LwcTemplateDefinitionProvider implements vscode.DefinitionProvider {
    provideDefinition(document: vscode.TextDocument, position: vscode.Position): vscode.Location | undefined {
        const file = document.uri.fsPath;
        if (!isLwcTemplate(file)) return undefined;
        const target = LwcResolver.resolve(file, document.offsetAt(position));
        if (!target) return undefined;
        return new vscode.Location(vscode.Uri.file(target.file), new vscode.Position(0, target.offset));
    }
}

export class LwcImportDefinitionProvider implements vscode.DefinitionProvider {
    constructor(private readonly resolver: ApexResolver) {}

    provideDefinition(document: vscode.TextDocument, position: vscode.Position): vscode.Location[] | undefined {
        const file = document.uri.fsPath;
        if (!isLwcScript(file) || isLwcTemplate(file)) return undefined;
        const text = document.getText();
        const offset = document.offsetAt(position);
        const literal = stringAt(text, offset);
        if (literal) {
            if (isSalesforceImport(literal.value)) {
                return salesforceImportTargets(file, literal.value, this.resolver).map(t =>
                    new vscode.Location(vscode.Uri.file(t.file), new vscode.Position(0, t.offset)));
            }
            if (isModuleImport(literal.value)) {
                return LwcModules.component(file, literal.value.replace(/^['"]?c\/|['"]?$/g, ''))
                    .map(f => new vscode.Location(vscode.Uri.file(f), new vscode.Position(0, 0)));
            }
            return undefined;
        }
        const word = wordAt(text, offset);
        if (!word) return undefined;
        const apexTargets = importedSalesforceTargets(file, offset, word.word, this.resolver);
        if (apexTargets.length > 0) {
            return apexTargets.map(t =>
                new vscode.Location(vscode.Uri.file(t.file), new vscode.Position(0, t.offset)));
        }
        const target = importedDefinition(file, word.start, word.word);
        if (!target) return undefined;
        return [new vscode.Location(vscode.Uri.file(target.file), new vscode.Position(0, target.offset))];
    }
}
