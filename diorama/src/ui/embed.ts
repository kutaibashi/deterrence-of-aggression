// Addresses for sharing: the embed address (?embed=1) and its <iframe> snippet, and the short site line the share
// picture prints. No site address is fixed in the code (hosting is the owner's call), so both read the page's own.

export const BOARD_TITLE = 'ردع العدوان: مجسّم المعركة';

/** Queries for shots and tests that an embed must not carry. */
const DROP = ['t', 'tier', 'hud', 'motion', 'present', 'embed', 'text'];

/** The page address with embed=1: the step kept, the hash and test-only queries dropped. */
export function embedUrl(href: string): string {
    const u = new URL(href);
    for (const k of DROP) u.searchParams.delete(k);
    u.searchParams.set('embed', '1');
    u.hash = '';
    return u.toString();
}

const attr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** A copyable <iframe> for the page at `href`: titled, lazy, 16:9, full screen allowed. */
export function embedSnippet(href: string): string {
    return `<iframe src="${attr(embedUrl(href))}" title="${attr(BOARD_TITLE)}" loading="lazy" style="width:100%;aspect-ratio:16/9;min-height:380px;border:0" allow="fullscreen" allowfullscreen></iframe>`;
}

/** «example.org/diorama»: host and path, without scheme, www, query, hash, index.html or a trailing slash. */
export function siteLine(href: string): string {
    const u = new URL(href);
    const path = u.pathname.replace(/index\.html$/, '').replace(/\/+$/, '');
    return `${u.host.replace(/^www\./, '')}${path}`;
}
