// Port of MarkupCompletion.kt: SLDS classes, Lightning/Aura tags and directives in Salesforce markup.
import * as path from 'path';
import * as vscode from 'vscode';
import { documentText, walkFiles, workspaceRoot } from '../util';
import { isLwcTemplate } from './template';

export const SALESFORCE_MARKUP_EXTENSIONS = new Set([
    'cmp', 'app', 'evt', 'intf', 'design', 'auradoc', 'tokens', 'page', 'component', 'email',
]);

export function isSalesforceMarkup(file: string): boolean {
    return SALESFORCE_MARKUP_EXTENSIONS.has(path.extname(file).slice(1).toLowerCase());
}

const DOUBLE_QUOTE_VALUE = /([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)$/;
const SINGLE_QUOTE_VALUE = /([A-Za-z_:][\w:.-]*)\s*=\s*'([^']*)$/;
const TAG_NAME_AT_END = /<\/?([A-Za-z][\w:-]*)?$/;
const CLASS_ATTRIBUTES = new Set(['class', 'classname', 'styleclass']);

function isTokenChar(c: string): boolean {
    return /[A-Za-z0-9_:-]/.test(c);
}

function toKebabCase(name: string): string {
    let out = '';
    for (let i = 0; i < name.length; i++) {
        if (/[A-Z]/.test(name[i]) && i > 0 && name[i - 1] !== '-') out += '-';
        out += name[i].toLowerCase();
    }
    return out;
}

function projectComponents(lwc: boolean): [string, string][] {
    const root = workspaceRoot();
    if (!root) return [];
    const extension = lwc ? '.html' : '.cmp';
    const names = new Set<string>();
    for (const file of walkFiles(root)) {
        if (!file.toLowerCase().endsWith(extension)) continue;
        const normalized = file.split(path.sep).join('/');
        if (['/.sfdx/', '/.sf/', '/.history/'].some(tool => normalized.includes(tool))) continue;
        const folder = path.basename(path.dirname(file));
        if (lwc && normalized.includes('/lwc/') && folder === path.basename(file, '.html')) {
            names.add('c-' + toKebabCase(folder));
        } else if (!lwc) {
            names.add('c:' + path.basename(file, '.cmp'));
        }
    }
    return [...names].sort().map(name => [name, lwc ? 'Project LWC' : 'Project Aura component']);
}

const LWC_TAGS: [string, string][] = [
    ['lightning-accordion', 'LWC Accordion'], ['lightning-accordion-section', 'LWC Accordion Section'],
    ['lightning-avatar', 'LWC Avatar'], ['lightning-badge', 'LWC Badge'], ['lightning-button', 'LWC Button'],
    ['lightning-button-group', 'LWC Button Group'], ['lightning-button-icon', 'LWC Button Icon'],
    ['lightning-button-icon-stateful', 'LWC Stateful Button Icon'], ['lightning-button-menu', 'LWC Button Menu'],
    ['lightning-card', 'LWC Card'], ['lightning-carousel', 'LWC Carousel'],
    ['lightning-carousel-image', 'LWC Carousel Image'], ['lightning-checkbox-group', 'LWC Checkbox Group'],
    ['lightning-combobox', 'LWC Combobox'], ['lightning-datatable', 'LWC Datatable'],
    ['lightning-dual-listbox', 'LWC Dual Listbox'], ['lightning-dynamic-icon', 'LWC Dynamic Icon'],
    ['lightning-file-upload', 'LWC File Upload'], ['lightning-formatted-address', 'LWC Formatted Address'],
    ['lightning-formatted-date-time', 'LWC Formatted Date Time'], ['lightning-formatted-email', 'LWC Formatted Email'],
    ['lightning-formatted-location', 'LWC Formatted Location'], ['lightning-formatted-name', 'LWC Formatted Name'],
    ['lightning-formatted-number', 'LWC Formatted Number'], ['lightning-formatted-phone', 'LWC Formatted Phone'],
    ['lightning-formatted-rich-text', 'LWC Formatted Rich Text'], ['lightning-formatted-text', 'LWC Formatted Text'],
    ['lightning-formatted-time', 'LWC Formatted Time'], ['lightning-formatted-url', 'LWC Formatted URL'],
    ['lightning-icon', 'LWC Icon'], ['lightning-input', 'LWC Input'],
    ['lightning-input-address', 'LWC Input Address'], ['lightning-input-location', 'LWC Input Location'],
    ['lightning-input-name', 'LWC Input Name'], ['lightning-input-rich-text', 'LWC Input Rich Text'],
    ['lightning-layout', 'LWC Layout'], ['lightning-layout-item', 'LWC Layout Item'], ['lightning-map', 'LWC Map'],
    ['lightning-menu', 'LWC Menu'], ['lightning-menu-divider', 'LWC Menu Divider'],
    ['lightning-menu-group', 'LWC Menu Group'], ['lightning-menu-item', 'LWC Menu Item'],
    ['lightning-menu-subheader', 'LWC Menu Subheader'], ['lightning-pill', 'LWC Pill'],
    ['lightning-pill-container', 'LWC Pill Container'], ['lightning-progress-bar', 'LWC Progress Bar'],
    ['lightning-progress-indicator', 'LWC Progress Indicator'], ['lightning-progress-step', 'LWC Progress Step'],
    ['lightning-radio-group', 'LWC Radio Group'], ['lightning-record-edit-form', 'LWC Record Edit Form'],
    ['lightning-record-form', 'LWC Record Form'], ['lightning-record-picker', 'LWC Record Picker'],
    ['lightning-record-view-form', 'LWC Record View Form'], ['lightning-slider', 'LWC Slider'],
    ['lightning-spinner', 'LWC Spinner'], ['lightning-tab', 'LWC Tab'], ['lightning-tabset', 'LWC Tabset'],
    ['lightning-textarea', 'LWC Textarea'], ['lightning-tile', 'LWC Tile'], ['lightning-tree', 'LWC Tree'],
    ['lightning-tree-grid', 'LWC Tree Grid'], ['lightning-vertical-navigation', 'LWC Vertical Navigation'],
];

const AURA_TAGS: [string, string][] = [
    ['aura:component', 'Aura Component'], ['aura:attribute', 'Aura Attribute'], ['aura:event', 'Aura Event'],
    ['aura:handler', 'Aura Handler'], ['aura:if', 'Aura If'], ['aura:iteration', 'Aura Iteration'],
    ['aura:method', 'Aura Method'], ['aura:registerEvent', 'Aura Register Event'], ['aura:fire', 'Aura Fire Event'],
    ['aura:interface', 'Aura Interface'], ['aura:application', 'Aura Application'], ['aura:set', 'Aura Set'],
    ['aura:unescapedHtml', 'Aura Unescaped HTML'], ['aura:html', 'Aura HTML'],
    ['lightning:button', 'Lightning Button'], ['lightning:buttonIcon', 'Lightning Button Icon'],
    ['lightning:buttonGroup', 'Lightning Button Group'], ['lightning:buttonMenu', 'Lightning Button Menu'],
    ['lightning:checkboxGroup', 'Lightning Checkbox Group'], ['lightning:combobox', 'Lightning Combobox'],
    ['lightning:card', 'Lightning Card'], ['lightning:icon', 'Lightning Icon'], ['lightning:input', 'Lightning Input'],
    ['lightning:textarea', 'Lightning Textarea'], ['lightning:select', 'Lightning Select'],
    ['lightning:radioGroup', 'Lightning Radio Group'], ['lightning:layout', 'Lightning Layout'],
    ['lightning:layoutItem', 'Lightning Layout Item'], ['lightning:spinner', 'Lightning Spinner'],
    ['lightning:formattedNumber', 'Lightning Formatted Number'], ['lightning:formattedText', 'Lightning Formatted Text'],
    ['lightning:formattedDateTime', 'Lightning Formatted DateTime'], ['lightning:formattedEmail', 'Lightning Formatted Email'],
    ['lightning:formattedPhone', 'Lightning Formatted Phone'], ['lightning:formattedUrl', 'Lightning Formatted URL'],
    ['lightning:recordViewForm', 'Lightning Record View Form'], ['lightning:recordEditForm', 'Lightning Record Edit Form'],
    ['lightning:recordForm', 'Lightning Record Form'], ['lightning:outputField', 'Lightning Output Field'],
    ['lightning:inputField', 'Lightning Input Field'], ['lightning:verticalNavigation', 'Lightning Vertical Navigation'],
    ['lightning:verticalNavigationItem', 'Lightning Vertical Navigation Item'],
    ['apex:page', 'Visualforce Page'], ['apex:form', 'Visualforce Form'],
    ['apex:pageBlock', 'Visualforce Page Block'], ['apex:pageBlockSection', 'Visualforce Page Block Section'],
    ['apex:outputText', 'Visualforce Output Text'], ['apex:inputText', 'Visualforce Input Text'],
    ['apex:commandButton', 'Visualforce Command Button'],
];

const LWC_ATTRIBUTES: [string, string][] = [
    ['class', 'CSS classes'], ['key', 'LWC key'], ['lwc:if', 'LWC conditional'],
    ['lwc:elseif', 'LWC conditional'], ['lwc:else', 'LWC conditional'], ['lwc:ref', 'LWC template ref'],
    ['lwc:dom', 'LWC DOM (manual)'], ['lwc:spread', 'LWC spread attributes'],
    ['lwc:on', 'LWC dynamic listener'], ['lwc:external', 'LWC external tag'],
    ['lwc:inner-html', 'LWC inner HTML'], ['lwc:render-mode', 'LWC render mode'],
    ['lwc:preserve-comments', 'LWC preserve comments'], ['if:true', 'Legacy LWC conditional'],
    ['if:false', 'Legacy LWC conditional'], ['for:each', 'Legacy LWC loop'],
    ['for:item', 'Legacy LWC loop item'], ['for:index', 'Legacy LWC loop index'],
    ['onclick', 'Event handler'], ['ondblclick', 'Event handler'], ['onchange', 'Event handler'],
    ['oninput', 'Event handler'], ['onsubmit', 'Event handler'], ['onfocus', 'Event handler'],
    ['onblur', 'Event handler'], ['onkeydown', 'Event handler'], ['onkeyup', 'Event handler'],
];

function auraAttributes(tagPart: string): [string, string][] {
    const tagName = tagPart.replace(/^</, '').split(' ')[0].trim();
    const specific: Record<string, [string, string][]> = {
        'aura:attribute': [
            ['name', 'Attribute name'], ['type', 'Attribute type'], ['default', 'Default value'],
            ['access', 'public / private / global'], ['description', 'Description'], ['required', 'true or false'],
        ],
        'aura:component': [
            ['controller', 'Apex or JS controller'], ['extends', 'Parent component'], ['implements', 'Interfaces'],
            ['access', 'public / private / global'], ['description', 'Description'],
        ],
        'aura:application': [
            ['controller', 'Apex or JS controller'], ['extends', 'Parent component'], ['implements', 'Interfaces'],
            ['access', 'public / private / global'], ['description', 'Description'],
        ],
        'aura:interface': [
            ['controller', 'Apex or JS controller'], ['extends', 'Parent component'], ['implements', 'Interfaces'],
            ['access', 'public / private / global'], ['description', 'Description'],
        ],
        'aura:handler': [
            ['name', 'Event name'], ['value', 'Component event'], ['event', 'Browser/system event'], ['action', 'Handler method'],
        ],
        'aura:if': [['isTrue', 'Condition expression']],
        'aura:iteration': [['items', 'Collection to iterate'], ['var', 'Item variable'], ['indexVar', 'Index variable']],
        'aura:method': [['name', 'Method name'], ['action', 'Controller method'], ['access', 'Access'], ['description', 'Description']],
        'aura:event': [['type', 'COMPONENT or APPLICATION'], ['access', 'Access'], ['description', 'Description']],
        'aura:registerEvent': [['name', 'Event name'], ['type', 'Event type']],
        'aura:fire': [['event', 'Event name'], ['type', 'Event type']],
        'aura:set': [['attribute', 'Attribute to set'], ['value', 'Value']],
    };
    const general: [string, string][] = [
        ['aura:id', 'Aura component reference id'], ['id', 'Element id'], ['class', 'SLDS / CSS classes'],
        ['style', 'Inline CSS'], ['onclick', 'Click handler'], ['value', 'Value'], ['name', 'Name'],
    ];
    return [...(specific[tagName] ?? []), ...general];
}

function buildSldsClasses(): [string, string][] {
    const list: [string, string][] = [];
    const seen = new Set<string>();
    const group = (description: string, ...names: string[]): void => {
        for (const name of names) {
            if (!seen.has(name)) { seen.add(name); list.push([name, `${description} SLDS`]); }
        }
    };

    group('Button',
        'slds-button', 'slds-button_brand', 'slds-button_outline-brand', 'slds-button_neutral',
        'slds-button_success', 'slds-button_destructive', 'slds-button_text-destructive',
        'slds-button_inverse', 'slds-button_inverse-disabled', 'slds-button_stretch',
        'slds-button_icon', 'slds-button_icon-border', 'slds-button_icon-container',
        'slds-button_icon-inverse', 'slds-button_icon-bare', 'slds-button__icon',
        'slds-button__icon_left', 'slds-button__icon_right', 'slds-button-group', 'slds-button-group-list');

    group('Grid',
        'slds-grid', 'slds-grid_vertical', 'slds-wrap', 'slds-nowrap',
        'slds-grid_align-center', 'slds-grid_align-space-between', 'slds-grid_align-space-around',
        'slds-grid_align-space-evenly', 'slds-grid_align-end', 'slds-grid_align-spread',
        'slds-grid_vertical-align-center', 'slds-grid_vertical-align-end', 'slds-grid_vertical-align-start',
        'slds-gutters', 'slds-gutters_x-small', 'slds-gutters_small', 'slds-gutters_medium',
        'slds-gutters_large', 'slds-gutters_x-large', 'slds-gutters_xx-large',
        'slds-gutters_around', 'slds-gutters_around-x-small', 'slds-gutters_around-small',
        'slds-gutters_around-medium', 'slds-gutters_around-large');
    group('Grid column',
        'slds-col', 'slds-col_auto', 'slds-col_no-flex', 'slds-col_bump-left', 'slds-col_bump-right',
        'slds-col_bump-top', 'slds-col_bump-bottom', 'slds-col_rule', 'slds-col_padded', 'slds-col_padded-small',
        'slds-col_padded-medium', 'slds-col_padded-large', 'slds-col_padded-x-large');
    for (const bp of ['small', 'medium', 'large']) {
        for (let col = 1; col <= 12; col++) list.push([`slds-col_${bp}_${col}`, `Grid column ${bp}`]);
    }
    list.push(['slds-size_1-of-1', 'Width 100% SLDS']);
    for (const den of [2, 3, 4, 5, 6, 8, 12]) {
        for (let num = 1; num < den; num++) list.push([`slds-size_${num}-of-${den}`, `Width ${num}/${den} SLDS`]);
    }
    group('Size', 'slds-size_xx-small', 'slds-size_x-small', 'slds-size_small', 'slds-size_medium',
        'slds-size_large', 'slds-size_x-large', 'slds-size_xx-large', 'slds-size_full-width');

    const spaceSizes = ['none', 'xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large'];
    for (const [kind, label] of [['m', 'Margin'], ['p', 'Padding']]) {
        for (const [dir, dirLabel] of [
            ['around', 'around'], ['vertical', 'vertical'], ['horizontal', 'horizontal'],
            ['top', 'top'], ['bottom', 'bottom'], ['left', 'left'], ['right', 'right'],
        ]) {
            for (const size of spaceSizes) {
                list.push([`slds-${kind}-${dir[0]}_${size}`, `${label} ${dirLabel} ${size} SLDS`]);
            }
        }
    }

    group('Card',
        'slds-card', 'slds-card__header', 'slds-card__body', 'slds-card__body_inner', 'slds-card__footer',
        'slds-section-title', 'slds-section-title__title', 'slds-section-title_divider',
        'slds-page-header', 'slds-page-header__row', 'slds-page-header__col-title', 'slds-page-header__col-actions',
        'slds-page-header__col-description', 'slds-page-header__title', 'slds-page-header__label',
        'slds-page-header__info', 'slds-page-header__title-icon', 'slds-box', 'slds-box_x-small',
        'slds-box_small', 'slds-box_medium', 'slds-box_large', 'slds-box_noborder', 'slds-box_pull-padded-small');
    group('Divider', 'slds-divider_top', 'slds-divider_right', 'slds-divider_bottom', 'slds-divider_left');

    group('Typography',
        'slds-text-heading_small', 'slds-text-heading_medium', 'slds-text-heading_large', 'slds-text-heading_label',
        'slds-text-body_regular', 'slds-text-body_small', 'slds-text-title', 'slds-text-title_caps',
        'slds-text-color_default', 'slds-text-color_weak', 'slds-text-color_inverse', 'slds-text-color_success',
        'slds-text-color_destructive', 'slds-text-color_brand', 'slds-text-align_left', 'slds-text-align_center',
        'slds-text-align_right', 'slds-text-align_justify', 'slds-text-link_reset', 'slds-truncate',
        'slds-line-clamp_1', 'slds-line-clamp_2', 'slds-line-clamp_3', 'slds-hyphenate', 'slds-assistive-text',
        'slds-assistive-text_only-focus');

    group('Utility',
        'slds-show', 'slds-hide', 'slds-hidden', 'slds-show_block', 'slds-show_inline', 'slds-show_inline-block',
        'slds-visibility_hidden', 'slds-visibility_visible', 'slds-grow', 'slds-shrink', 'slds-shrink-none',
        'slds-clearfix', 'slds-float_left', 'slds-float_right', 'slds-float_none',
        'slds-scrollable_x', 'slds-scrollable_y', 'slds-scrollable_none', 'slds-overflow_hidden',
        'slds-border_top', 'slds-border_right', 'slds-border_bottom', 'slds-border_left', 'slds-border_all',
        'slds-border_none', 'slds-theme_border_bottom', 'slds-theme_default', 'slds-theme_shade',
        'slds-theme_inverse', 'slds-theme_alt', 'slds-theme_alt-inverse', 'slds-theme_brand', 'slds-theme_custom');

    group('Form',
        'slds-form-element', 'slds-form-element_stacked', 'slds-form-element_horizontal',
        'slds-form-element__label', 'slds-form-element__control', 'slds-form-element__help',
        'slds-form-element__static', 'slds-form-element__text', 'slds-form-element__metadata',
        'slds-form_compound', 'slds-input', 'slds-textarea', 'slds-select',
        'slds-input_has-icon', 'slds-input_has-icon_left', 'slds-input_has-icon_right',
        'slds-input__icon', 'slds-input__icon_left', 'slds-input__icon_right',
        'slds-checkbox', 'slds-checkbox__label', 'slds-checkbox_button', 'slds-radio',
        'slds-radio__label', 'slds-radio_button', 'slds-radio_group');

    group('Icon', 'slds-icon', 'slds-icon_xx-small', 'slds-icon_x-small', 'slds-icon_small',
        'slds-icon_medium', 'slds-icon_large', 'slds-icon_container', 'slds-icon_container_circle');
    group('Badge', 'slds-badge', 'slds-badge_inverse', 'slds-badge_lightest');
    group('Pill', 'slds-pill', 'slds-pill__label', 'slds-pill__action', 'slds-pill_container', 'slds-pill_list');
    group('Alert', 'slds-alert', 'slds-alert_warning', 'slds-alert_error', 'slds-alert_success',
        'slds-alert_info', 'slds-alert_text-warning', 'slds-alert_text-error', 'slds-alert_container');
    group('Toast', 'slds-notify', 'slds-notify_toast', 'slds-notify_alert', 'slds-notify_container');
    group('Modal', 'slds-modal', 'slds-modal_small', 'slds-modal_medium', 'slds-modal_large',
        'slds-modal__header', 'slds-modal__content', 'slds-modal__footer', 'slds-modal_footer__right',
        'slds-backdrop', 'slds-backdrop_open');
    group('Tabs', 'slds-tabs_default', 'slds-tabs_default__nav', 'slds-tabs_default__item',
        'slds-tabs_default__link', 'slds-tabs_scoped', 'slds-tabs_scoped__nav', 'slds-tabs_scoped__item',
        'slds-tabs_scoped__content', 'slds-tabs__content');
    group('Menu', 'slds-dropdown', 'slds-dropdown_right', 'slds-dropdown_length-3', 'slds-dropdown_length-5',
        'slds-dropdown_length-7', 'slds-dropdown_length-10', 'slds-dropdown__item', 'slds-listbox',
        'slds-listbox_vertical', 'slds-listbox__item', 'slds-listbox__option',
        'slds-listbox__option_plain', 'slds-listbox__option_selected');
    group('Table', 'slds-table', 'slds-table_bordered', 'slds-table_cell-buffer', 'slds-table_striped',
        'slds-table_fixed-layout', 'slds-table_edit', 'slds-table_header-fixed');
    group('List', 'slds-list_dotted', 'slds-list_ordered', 'slds-list_vertical', 'slds-list_horizontal');
    group('Media', 'slds-media', 'slds-media__figure', 'slds-media__body', 'slds-media_center',
        'slds-media_small', 'slds-media_large');
    group('Tile', 'slds-tile', 'slds-tile_board', 'slds-tile_grid', 'slds-tile__title');
    group('Tree', 'slds-tree', 'slds-tree__branch', 'slds-tree__item', 'slds-tree__item-label');
    group('Progress', 'slds-progress-bar', 'slds-progress-bar__value', 'slds-progress-ring',
        'slds-spinner', 'slds-spinner_x-small', 'slds-spinner_small', 'slds-spinner_medium', 'slds-spinner_large');
    return list;
}

export const SLDS_CLASSES = buildSldsClasses();

/** The range of the half-typed token immediately before [position]. */
function tokenRange(document: vscode.TextDocument, position: vscode.Position): vscode.Range {
    let start = document.offsetAt(position);
    const text = document.getText();
    while (start > 0 && isTokenChar(text[start - 1])) start--;
    return new vscode.Range(document.positionAt(start), position);
}

export class MarkupCompletionProvider implements vscode.CompletionItemProvider {
    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] {
        const file = document.uri.fsPath;
        const isLwc = isLwcTemplate(file);
        const isAura = !isLwc && isSalesforceMarkup(file);
        if (!isLwc && !isAura) return [];

        const offset = document.offsetAt(position);
        const before = document.getText().substring(0, offset);
        // Never inside comments or <script>/<style> bodies
        if (before.lastIndexOf('<!--') > before.lastIndexOf('-->')) return [];
        if (before.toLowerCase().lastIndexOf('<script') > before.toLowerCase().lastIndexOf('</script')) return [];
        if (before.toLowerCase().lastIndexOf('<style') > before.toLowerCase().lastIndexOf('</style')) return [];

        const lastLt = before.lastIndexOf('<');
        if (lastLt <= before.lastIndexOf('>')) return [];
        const tagPart = before.substring(lastLt);
        const items: vscode.CompletionItem[] = [];

        const valueMatch = DOUBLE_QUOTE_VALUE.exec(tagPart) ?? SINGLE_QUOTE_VALUE.exec(tagPart);
        if (valueMatch) {
            if (!CLASS_ATTRIBUTES.has(valueMatch[1].toLowerCase())) return [];
            const rawTail = (valueMatch[2].split(' ').pop() ?? '').split('\n').pop() ?? '';
            let endToken = rawTail.length;
            while (endToken > 0 && isTokenChar(rawTail[endToken - 1])) endToken--;
            const token = rawTail.substring(endToken);
            const range = tokenRange(document, position);
            for (const [name, description] of SLDS_CLASSES) {
                if (token && !name.toLowerCase().startsWith(token.toLowerCase())) continue;
                const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Class);
                item.detail = description;
                item.range = range;
                items.push(item);
            }
            return items;
        }

        const tagMatch = TAG_NAME_AT_END.exec(tagPart);
        if (tagMatch) {
            const tagPrefix = tagMatch[1] ?? '';
            const from = document.positionAt(lastLt + (before[lastLt + 1] === '/' ? 2 : 1));
            const range = new vscode.Range(from, position);
            const tags = [...(isLwc ? LWC_TAGS : AURA_TAGS), ...projectComponents(isLwc)];
            for (const [name, description] of tags) {
                if (tagPrefix && !name.toLowerCase().startsWith(tagPrefix.toLowerCase())) continue;
                const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Class);
                item.detail = description;
                item.range = range;
                items.push(item);
            }
            return items;
        }

        const range = tokenRange(document, position);
        const attrPrefix = document.getText(range);
        const attributes = isLwc ? LWC_ATTRIBUTES : auraAttributes(tagPart);
        for (const [name, description] of attributes) {
            if (attrPrefix && !name.toLowerCase().startsWith(attrPrefix.toLowerCase())) continue;
            const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Property);
            item.detail = description;
            item.range = range;
            items.push(item);
        }
        return items;
    }
}

export { documentText };
