const MENTION_TOKEN_RE = /@\[([^\]]{1,100})\]\(user:(\d+)\)/g;

export function extractMentionedUserIds(markdown: string): number[] {
    const ids = new Set<number>();
    MENTION_TOKEN_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = MENTION_TOKEN_RE.exec(markdown)) !== null) {
        const id = Number(match[2]);
        if (Number.isInteger(id) && id > 0) ids.add(id);
    }
    return [...ids];
}

export function formatMentionsForMarkdown(markdown: string): string {
    return markdown.replace(MENTION_TOKEN_RE, (_full, name: string, id: string) => `[@${name}](/members/${id})`);
}

export function stripMentionTokens(markdown: string): string {
    return markdown.replace(MENTION_TOKEN_RE, (_full, name: string) => `@${name}`);
}
