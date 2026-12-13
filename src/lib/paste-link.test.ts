import { describe, expect, test } from 'bun:test';
import { convertPastedLinkToMarkdown } from './paste-link';

describe('convertPastedLinkToMarkdown', () => {
    test('wraps selected text with pasted URL', () => {
        expect(convertPastedLinkToMarkdown({
            plainText: 'https://example.com/guide',
            selectedText: 'this guide',
            textBeforeCursor: 'Check out ',
        })).toBe('[this guide](https://example.com/guide)');
    });

    test('converts bare pasted URL into a readable Markdown link', () => {
        expect(convertPastedLinkToMarkdown({
            plainText: 'https://www.fortworth.com/events/',
            selectedText: '',
            textBeforeCursor: 'See ',
        })).toBe('[fortworth.com/events](https://www.fortworth.com/events/)');
    });

    test('converts single copied HTML anchor into Markdown link', () => {
        expect(convertPastedLinkToMarkdown({
            plainText: 'Fort Worth Library',
            html: '<a href="https://www.fortworthtexas.gov/library">Fort Worth Library</a>',
            selectedText: '',
            textBeforeCursor: '',
        })).toBe('[Fort Worth Library](https://www.fortworthtexas.gov/library)');
    });

    test('does not double-wrap when pasting inside an existing Markdown link target', () => {
        expect(convertPastedLinkToMarkdown({
            plainText: 'https://example.com',
            selectedText: '',
            textBeforeCursor: '[click here](',
        })).toBeNull();
    });

    test('ignores normal non-URL text pastes', () => {
        expect(convertPastedLinkToMarkdown({
            plainText: 'Just a regular sentence.',
            selectedText: '',
            textBeforeCursor: '',
        })).toBeNull();
    });
});
