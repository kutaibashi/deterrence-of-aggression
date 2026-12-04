// A link back to the site that hosts this build, when the build was made for one: VITE_HOME_URL and VITE_HOME_LABEL
// (the host's name) are set at build time (scripts/site-build.mjs). A plain build shows nothing.

export function HomeLink() {
    const href = import.meta.env.VITE_HOME_URL as string | undefined;
    const label = import.meta.env.VITE_HOME_LABEL as string | undefined;
    if (!href || !label) return null;
    return (
        <a className="btn btn--dark btn--link btn--home" href={href}>
            <span aria-hidden="true">→ </span>
            {label}
        </a>
    );
}
