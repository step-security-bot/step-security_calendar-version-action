import { getWeek } from 'date-fns';

// ── CalVer formatter ─────────────────────────────────────────────────────────

type TokenResolver = (d: Date) => string;

const TOKEN_MAP: Record<string, TokenResolver> = {
    YYYY: d => d.getFullYear().toString(),
    YY:   d => (d.getFullYear() % 100).toString(),
    '0Y': d => (d.getFullYear() % 100).toString().padStart(2, '0'),
    MM:   d => (d.getMonth() + 1).toString(),
    '0M': d => (d.getMonth() + 1).toString().padStart(2, '0'),
    WW:   d => getWeek(d).toString(),
    '0W': d => getWeek(d).toString().padStart(2, '0'),
    DD:   d => d.getDate().toString(),
    '0D': d => d.getDate().toString().padStart(2, '0'),
};

const TOKEN_PATTERN = /YYYY|YY|0Y|MM|0M|WW|0W|DD|0D/g;

export function formatCalverDate(date: Date, pattern: string): string {
    return pattern.replace(TOKEN_PATTERN, token => TOKEN_MAP[token]?.(date) ?? token);
}

export const CalverFormatter = { formatDate: formatCalverDate };

// ── Input validation ──────────────────────────────────────────────────────────

export class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ValidationError';
    }
}

export function validateInputs(format: string, dateFormat: string): boolean {
    if (!format.includes('%NOW%')) {
        throw new ValidationError('Format must include %NOW% placeholder');
    }
    try {
        formatCalverDate(new Date(), dateFormat);
    } catch (err) {
        throw new ValidationError(
            `Invalid date format: ${dateFormat}. Error: ${err instanceof Error ? err.message : String(err)}`
        );
    }
    return true;
}

// ── Version generator ─────────────────────────────────────────────────────────

export interface VersionContext {
    date: Date;
    tags: string[];
    cachedCount?: number;
}

export class VersionGenerator {
    constructor(
        readonly format: string,
        readonly dateFormat: string,
    ) {}

    generatePattern(date: Date): string {
        return this.format.replace('%NOW%', formatCalverDate(date, this.dateFormat));
    }

    findHighestCount(tags: string[], pattern: string): number {
        const [beforeMicro, afterMicro] = pattern.split('%MICRO%');
        const re = new RegExp(`^${beforeMicro}([0-9]+)${afterMicro}$`);
        return tags.reduce((max, tag) => {
            const m = tag.match(re);
            return m ? Math.max(max, parseInt(m[1], 10)) : max;
        }, -1);
    }

    generate(ctx: VersionContext): string {
        const pattern = this.generatePattern(ctx.date);
        const highest = ctx.cachedCount !== undefined && ctx.cachedCount >= 0
            ? ctx.cachedCount
            : this.findHighestCount(ctx.tags, pattern);
        return pattern.replace('%MICRO%', (highest + 1).toString());
    }
}
