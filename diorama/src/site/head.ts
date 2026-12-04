// The page head for a build hosted on a site (scripts/site-build.mjs): description, canonical address and the share
// preview (Open Graph and the large card), so a shared link shows the board's own title, line and picture.

export interface SiteInfo {
    /** The page's absolute https address, ending in a slash. */
    url: string;
    title: string;
    description: string;
    /** The preview picture, relative to the page's address. */
    image: string;
    siteName: string;
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function siteHead(html: string, site: SiteInfo): string {
    if (!/^https:\/\/[^/]+\/.*\/$/.test(site.url)) throw new Error(`site url must be absolute https ending in /: ${site.url}`);
    const image = new URL(site.image, site.url).href;
    const tags = [
        `<meta name="description" content="${attr(site.description)}" />`,
        `<link rel="canonical" href="${attr(site.url)}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:locale" content="ar_AR" />`,
        `<meta property="og:site_name" content="${attr(site.siteName)}" />`,
        `<meta property="og:title" content="${attr(site.title)}" />`,
        `<meta property="og:description" content="${attr(site.description)}" />`,
        `<meta property="og:url" content="${attr(site.url)}" />`,
        `<meta property="og:image" content="${attr(image)}" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
    ];
    return html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${text(site.title)}</title>`)
        .replace('</head>', `${tags.map((t) => `    ${t}\n`).join('')}  </head>`);
}
