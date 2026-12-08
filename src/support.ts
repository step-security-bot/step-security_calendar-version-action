import * as core from '@actions/core';
import { readFile, access } from 'fs/promises';
import { join } from 'path';
import { ValidationError } from './versioning';

// ── Logger ────────────────────────────────────────────────────────────────────

function formatMessage(message: string, data: unknown): string {
    if (data) {
        const dataString = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        return `${message}\n${dataString}`;
    }
    return message;
}

export const ActionLogger = {
    debug(message: string, data: unknown = null): void {
        if (process.env.RUNNER_DEBUG === '1') core.debug(formatMessage(message, data));
    },
    info(message: string, data: unknown = null): void {
        core.info(formatMessage(message, data));
    },
    warning(message: string, data: unknown = null): void {
        core.warning(formatMessage(message, data));
    },
    error(message: string, data: unknown = null): void {
        core.error(formatMessage(message, data));
    },
    group(name: string, fn: () => void): void {
        core.startGroup(name);
        try { fn(); } finally { core.endGroup(); }
    },
    formatMessage,
};

// ── Tag cache ─────────────────────────────────────────────────────────────────

function makeCacheKey(pattern: string, date: Date): string {
    return `${pattern}-${date.toISOString().split('T')[0]}`;
}

export class TagCache {
    private readonly store = new Map<string, number>();

    get(pattern: string, date: Date): number | undefined {
        return this.store.get(makeCacheKey(pattern, date));
    }

    set(pattern: string, date: Date, count: number): void {
        this.store.set(makeCacheKey(pattern, date), count);
    }

    clear(): void {
        this.store.clear();
    }
}

// ── Hook system ───────────────────────────────────────────────────────────────

type HookCallback<T> = (context: T) => Promise<T>;

export interface HookContext {
    version?: string;
    releaseType?: string;
    date?: Date;
    tags?: string[];
    cachedCount?: number;
}

export const hookNames = {
    PRE_VERSION: 'preVersion',
    POST_VERSION: 'postVersion',
} as const;

export type HookName = typeof hookNames[keyof typeof hookNames];

export class HookSystem {
    private readonly hooks = new Map<string, HookCallback<HookContext>[]>();

    register(name: string, cb: HookCallback<HookContext>): void {
        const bucket = this.hooks.get(name) ?? [];
        bucket.push(cb);
        this.hooks.set(name, bucket);
    }

    async trigger(name: string, ctx: HookContext): Promise<HookContext> {
        const callbacks = this.hooks.get(name);
        if (!callbacks) return ctx;
        let current = ctx;
        for (const cb of callbacks) {
            current = await cb(current);
        }
        return current;
    }
}

// ── Config loader ─────────────────────────────────────────────────────────────

export interface CalverConfig {
    format?: string;
    dateFormat?: string;
    tag?: string;
    release?: string;
    'github-token'?: string;
    [key: string]: string | undefined;
}

const ALLOWED_KEYS = ['format', 'dateFormat', 'tag', 'release', 'github-token'] as const;

function warnUnknownKeys(config: CalverConfig): CalverConfig {
    const unknown = Object.keys(config).filter(k => !(ALLOWED_KEYS as readonly string[]).includes(k));
    if (unknown.length > 0) core.warning(`Unknown configuration keys found: ${unknown.join(', ')}`);
    return config;
}

async function fileExists(p: string): Promise<boolean> {
    return access(p).then(() => true).catch(() => false);
}

export async function loadConfig(): Promise<CalverConfig> {
    const configPath = join(process.env.GITHUB_WORKSPACE ?? '', '.github/calver.config.json');
    try {
        if (!(await fileExists(configPath))) return {};
        const raw = await readFile(configPath, 'utf8');
        return warnUnknownKeys(JSON.parse(raw) as CalverConfig);
    } catch (err) {
        throw new ValidationError(`Failed to load config: ${err instanceof Error ? err.message : String(err)}`);
    }
}

export const ConfigLoader = { loadConfig, validateConfig: warnUnknownKeys };
