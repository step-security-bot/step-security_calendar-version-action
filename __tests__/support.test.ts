import { HookSystem, hookNames, HookContext, TagCache } from '../src/support';

// ── HookSystem ────────────────────────────────────────────────────────────────

describe('hookNames constants', () => {
    it('exposes pre and post version hook identifiers', () => {
        expect(hookNames.PRE_VERSION).toBe('preVersion');
        expect(hookNames.POST_VERSION).toBe('postVersion');
    });
});

describe('HookSystem — registration and dispatch', () => {
    it('returns the original context when no hook is registered for the event', async () => {
        const sys = new HookSystem();
        const payload: HookContext = { version: '2026.01.0' };
        const out = await sys.trigger('noop', payload);
        expect(out).toBe(payload);
    });

    it('passes context through a single registered handler', async () => {
        const sys = new HookSystem();
        sys.register('release', async ctx => ({ ...ctx, signed: true } as HookContext));
        const out = await sys.trigger('release', { version: '1.0.0' });
        expect(out).toEqual({ version: '1.0.0', signed: true });
    });

    it('chains two handlers so the second receives the first handler output', async () => {
        const sys = new HookSystem();
        sys.register('pipe', async ctx => ({ ...ctx, step: 'a' } as HookContext));
        sys.register('pipe', async ctx => ({ ...ctx, step: ctx.version ? ctx.version + '+b' : 'b' } as HookContext));
        const out = await sys.trigger('pipe', { version: 'v1' });
        expect(out).toEqual({ version: 'v1', step: 'v1+b' });
    });

    it('fires handlers in registration order', async () => {
        const sys = new HookSystem();
        const fired: string[] = [];
        sys.register('ord', async ctx => { fired.push('first');  return ctx; });
        sys.register('ord', async ctx => { fired.push('second'); return ctx; });
        sys.register('ord', async ctx => { fired.push('third');  return ctx; });
        await sys.trigger('ord', {});
        expect(fired).toEqual(['first', 'second', 'third']);
    });

    it('awaits async handlers before continuing the chain', async () => {
        const sys = new HookSystem();
        const timeline: number[] = [];
        sys.register('async', async ctx => {
            await new Promise(r => setTimeout(r, 15));
            timeline.push(1);
            return ctx;
        });
        sys.register('async', async ctx => {
            timeline.push(2);
            return ctx;
        });
        await sys.trigger('async', {});
        expect(timeline).toEqual([1, 2]);
    });

    it('accumulates fields across the entire handler chain', async () => {
        const sys = new HookSystem();
        sys.register('acc', async ctx => ({ ...ctx, a: 1 } as HookContext));
        sys.register('acc', async ctx => ({ ...ctx, b: 2 } as HookContext));
        sys.register('acc', async ctx => ({ ...ctx, c: 3 } as HookContext));
        const out = await sys.trigger('acc', {});
        expect(out).toEqual({ a: 1, b: 2, c: 3 });
    });

    it('isolates handlers registered under different event names', async () => {
        const sys = new HookSystem();
        sys.register('x', async ctx => ({ ...ctx, fromX: true } as HookContext));
        sys.register('y', async ctx => ({ ...ctx, fromY: true } as HookContext));
        const outX = await sys.trigger('x', {});
        const outY = await sys.trigger('y', {});
        expect(outX).toEqual({ fromX: true });
        expect(outY).toEqual({ fromY: true });
    });
});

// ── TagCache ──────────────────────────────────────────────────────────────────

describe('TagCache — key isolation', () => {
    it('returns undefined for a key that was never written', () => {
        const c = new TagCache();
        expect(c.get('%NOW%.%MICRO%', new Date('2026-01-07'))).toBeUndefined();
    });

    it('returns the value that was written for the same pattern and date', () => {
        const c = new TagCache();
        const d = new Date('2026-01-07');
        c.set('p', d, 3);
        expect(c.get('p', d)).toBe(3);
    });

    it('distinguishes two different patterns on the same date', () => {
        const c = new TagCache();
        const d = new Date('2026-06-01');
        c.set('fmt-a', d, 0);
        c.set('fmt-b', d, 9);
        expect(c.get('fmt-a', d)).toBe(0);
        expect(c.get('fmt-b', d)).toBe(9);
    });

    it('distinguishes the same pattern on two consecutive days', () => {
        const c = new TagCache();
        const mon = new Date('2026-06-01');
        const tue = new Date('2026-06-02');
        c.set('p', mon, 2);
        c.set('p', tue, 7);
        expect(c.get('p', mon)).toBe(2);
        expect(c.get('p', tue)).toBe(7);
    });

    it('overwrites an existing entry with a newer value', () => {
        const c = new TagCache();
        const d = new Date('2026-01-01');
        c.set('p', d, 1);
        c.set('p', d, 5);
        expect(c.get('p', d)).toBe(5);
    });
});

describe('TagCache — clear', () => {
    it('makes every previously stored key a miss', () => {
        const c = new TagCache();
        const d1 = new Date('2026-01-01');
        const d2 = new Date('2026-02-01');
        c.set('x', d1, 1);
        c.set('y', d2, 2);
        c.clear();
        expect(c.get('x', d1)).toBeUndefined();
        expect(c.get('y', d2)).toBeUndefined();
    });

    it('allows fresh writes after a clear', () => {
        const c = new TagCache();
        const d = new Date('2026-01-01');
        c.set('p', d, 10);
        c.clear();
        c.set('p', d, 0);
        expect(c.get('p', d)).toBe(0);
    });
});
