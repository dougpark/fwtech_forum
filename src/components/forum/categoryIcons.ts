import type { Component } from 'vue';
import {
    BookOpen,
    Laptop,
    Lightbulb,
    MessageSquare,
    Presentation,
    Shield,
    Sparkles,
    Wrench,
} from 'lucide-vue-next';

export const CATEGORY_ICON_MAP: Record<string, Component> = {
    presentation: Presentation,
    laptop: Laptop,
    shield: Shield,
    lightbulb: Lightbulb,
    'message-square': MessageSquare,
    'book-open': BookOpen,
    wrench: Wrench,
    sparkles: Sparkles,
};

export function categoryIcon(name: string | null | undefined): Component {
    return (name && CATEGORY_ICON_MAP[name]) || MessageSquare;
}

export function categoryBadgeClass(colorToken: string | null | undefined): string {
    switch (colorToken) {
        case 'success':
            return 'bg-success-subtle text-success';
        case 'warning':
            return 'bg-warning-subtle text-warning';
        case 'danger':
            return 'bg-danger-subtle text-danger';
        default:
            return 'bg-accent/15 text-accent';
    }
}

export function formatRelativeTime(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
