import { describe, expect, it } from 'vitest';
import { embedSnippet, embedUrl, siteLine } from './embed';

describe('embedUrl', () => {
    it('adds embed=1 to the page address, keeps the step and drops the hash and the test-only queries', () => {
        expect(embedUrl('https://example.org/diorama/?day=7&step=1#x')).toBe('https://example.org/diorama/?day=7&step=1&embed=1');
        expect(embedUrl('https://example.org/?day=2&step=3&t=4400&tier=low&hud=0&motion=reduce&present=1')).toBe('https://example.org/?day=2&step=3&embed=1');
        expect(embedUrl('https://example.org/?embed=1&day=4&step=2')).toBe('https://example.org/?day=4&step=2&embed=1');
    });
});

describe('embedSnippet', () => {
    const snippet = embedSnippet('https://example.org/diorama/?day=7&step=1');

    it('is one iframe with a title, lazy loading and a 16:9 frame', () => {
        expect(snippet.startsWith('<iframe ')).toBe(true);
        expect(snippet.endsWith('></iframe>')).toBe(true);
        expect(snippet).toContain('title="ردع العدوان: مجسّم المعركة"');
        expect(snippet).toContain('loading="lazy"');
        expect(snippet).toContain('aspect-ratio:16/9');
        // A phone-wide frame would be too short for the card and the controls.
        expect(snippet).toContain('min-height:380px');
        expect(snippet).toContain('allowfullscreen');
    });

    it('points at the embed address, with & written as &amp; inside the attribute', () => {
        expect(snippet).toContain('src="https://example.org/diorama/?day=7&amp;step=1&amp;embed=1"');
        const doc = new DOMParserLike(snippet);
        expect(doc.src).toBe('https://example.org/diorama/?day=7&step=1&embed=1');
    });
});

describe('siteLine', () => {
    it('is the address without scheme, query, index.html or a trailing slash', () => {
        expect(siteLine('https://example.org/diorama/index.html?day=1&step=2#a')).toBe('example.org/diorama');
        expect(siteLine('http://127.0.0.1:8131/?text=1')).toBe('127.0.0.1:8131');
        expect(siteLine('https://www.example.org/')).toBe('example.org');
    });
});

/** Reads the src attribute back the way an HTML parser would (entities decoded), without a DOM. */
class DOMParserLike {
    src: string;
    constructor(html: string) {
        const m = /src="([^"]*)"/.exec(html);
        this.src = (m?.[1] ?? '').replace(/&amp;/g, '&');
    }
}
