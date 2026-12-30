// Port of Soql.kt
import { lex } from './lexer';
import { ApexOutline } from './outline';

/** The query as the org accepts it: without comments and without a final semicolon. */
export function withoutComments(text: string): string {
    let out = '';
    for (const token of lex(text)) {
        out += (token.type === 'LINE_COMMENT' || token.type === 'BLOCK_COMMENT') ? ' ' : token.text;
    }
    return out.trim().replace(/;$/, '').trimEnd();
}

/** How many separate queries there are. Subqueries are in brackets, so they do not count. */
export function count(text: string): number {
    const outline = new ApexOutline(text, true);
    return outline.tokens.reduce((n, t, i) =>
        n + (t.text.toLowerCase() === 'select' && outline.bracketAround(i) < 0 ? 1 : 0), 0);
}
