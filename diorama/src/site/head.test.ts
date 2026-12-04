import { describe, expect, it } from 'vitest';
import { siteHead } from './head';

const HTML = '<!doctype html>\n<html lang="ar" dir="rtl">\n  <head>\n    <title>ردع العدوان: مجسّم المعركة</title>\n  </head>\n  <body></body>\n</html>';
const SITE = {
    url: 'https://kutaibashikhani.com/deterrence-of-aggression/',
    title: 'ردع العدوان: مجسّم المعركة',
    description: 'وصف "قصير" & واضح',
    image: 'og.jpg',
    siteName: 'محمد قتيبة شيخاني',
};

describe('siteHead: the page head for a build hosted on a site', () => {
    it('adds the description, the canonical address and the share preview, once, before </head>', () => {
        const out = siteHead(HTML, SITE);
        expect(out).toContain('<link rel="canonical" href="https://kutaibashikhani.com/deterrence-of-aggression/" />');
        expect(out).toContain('<meta name="description" content="وصف &quot;قصير&quot; &amp; واضح" />');
        expect(out).toContain('<meta property="og:url" content="https://kutaibashikhani.com/deterrence-of-aggression/" />');
        expect(out).toContain('<meta property="og:image" content="https://kutaibashikhani.com/deterrence-of-aggression/og.jpg" />');
        expect(out).toContain('<meta property="og:locale" content="ar_AR" />');
        expect(out).toContain('<meta property="og:site_name" content="محمد قتيبة شيخاني" />');
        expect(out).toContain('<meta name="twitter:card" content="summary_large_image" />');
        expect(out.indexOf('canonical')).toBeLessThan(out.indexOf('</head>'));
        expect(out.match(/rel="canonical"/g)).toHaveLength(1);
    });
    it('keeps the title, or replaces it when another is given', () => {
        expect(siteHead(HTML, SITE)).toContain('<title>ردع العدوان: مجسّم المعركة</title>');
        expect(siteHead(HTML, { ...SITE, title: 'عنوان آخر' })).toContain('<title>عنوان آخر</title>');
    });
    it('refuses an address that is not absolute https', () => {
        expect(() => siteHead(HTML, { ...SITE, url: '/deterrence-of-aggression/' })).toThrow();
    });
});
