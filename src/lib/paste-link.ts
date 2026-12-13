const URL_RE = /^https?:\/\/[^\s<>()]+$/i;

function readableLabelForUrl(rawUrl: string): string {
    try {
        const parsed = new URL(rawUrl);
        const host = parsed.hostname.replace(/^www\./i, '');
        const path = parsed.pathname.replace(/\/+$/, '');
        const label = path && path !== '/' ? `${host}${path}` : host;
        return label.length > 50 ? `${label.slice(0, 49)}…` : label;
    } catch {
        return rawUrl;
    }
}

function escapeLinkLabel(label: string): string {
    return label.replace(/[[\]]/g, '\\$&').replace(/\s+/g, ' ').trim();
}

function extractSingleHtmlLink(html: string): { label: string; url: string } | null {
    const match = html.match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!match) return null;
    // Only convert when the pasted HTML is essentially a single link, not a whole paragraph.
    const remainder = html.replace(match[0], '').replace(/<[^>]+>/g, '').trim();
    if (remainder) return null;
    const url = match[1]?.trim() ?? '';
    if (!URL_RE.test(url)) return null;
    const label = match[2]!.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return { label: label || readableLabelForUrl(url), url };
}

/**
 * Converts a pasted URL or single HTML link into Markdown `[label](url)`.
 * Returns null when the paste should fall through to normal browser behavior.
 */
export function convertPastedLinkToMarkdown(params: {
    plainText: string;
    html?: string;
    selectedText: string;
    textBeforeCursor: string;
}): string | null {
    // Don't double-wrap if the user is pasting a URL into an existing Markdown link target: `[text](|)`
    if (/\]\([^)\s]*$/.test(params.textBeforeCursor)) return null;

    const trimmedPlain = params.plainText.trim();
    const trimmedSelection = params.selectedText.trim();

    if (URL_RE.test(trimmedPlain)) {
        const label = trimmedSelection ? escapeLinkLabel(trimmedSelection) : readableLabelForUrl(trimmedPlain);
        return `[${label}](${trimmedPlain})`;
    }

    if (params.html) {
        const htmlLink = extractSingleHtmlLink(params.html);
        if (htmlLink) {
            const label = escapeLinkLabel(trimmedSelection || htmlLink.label);
            return `[${label}](${htmlLink.url})`;
        }
    }

    return null;
}
