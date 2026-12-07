import { TagCache, HookSystem, hookNames, HookContext } from '../src/support';

// ── TagCache ──────────────────────────────────────────────────────────────────

describe('TagCache', () => {
    const PATTERN = '%NOW%-%COUNT%';
    const DATE_A  = new Date('2024-01-28');
    const DATE_B  = new Date('2024-01-29');

    let cache: TagCache;
    beforeEach(() => { cache = new TagCache(); });

    test('miss on empty cache', () => {
        expect(cache.get(PATTERN, DATE_A)).toBeUndefined();
    });

    test('stores and retrieves a value', () => {
        cache.set(PATTERN, DATE_A, 5);
        expect(cache.get(PATTERN, DATE_A)).toBe(5);
    });

    test('repeated gets return the same value', () => {
        cache.set(PATTERN, DATE_A, 7);
        expect(cache.get(PATTERN, DATE_A)).toBe(cache.get(PATTERN, DATE_A));
    });

    test('different patterns are stored independently', () => {
        cache.set('alpha-%NOW%', DATE_A, 5);
        cache.set('beta-%NOW%',  DATE_A, 10);
        expect(cache.get('alpha-%NOW%', DATE_A)).toBe(5);
        expect(cache.get('beta-%NOW%',  DATE_A)).toBe(10);
    });

    test('same pattern on different dates are stored independently', () => {
        cache.set(PATTERN, DATE_A, 5);
        cache.set(PATTERN, DATE_B, 10);
        expect(cache.get(PATTERN, DATE_A)).toBe(5);
        expect(cache.get(PATTERN, DATE_B)).toBe(10);
    });

    test('clear wipes all entries', () => {
        cache.set(PATTERN, DATE_A, 5);
        cache.clear();
        expect(cache.get(PATTERN, DATE_A)).toBeUndefined();
    });
});

// ── HookSystem ────────────────────────────────────────────────────────────────

describe('HookSystem', () => {
    let hs: HookSystem;
    beforeEach(() => { hs = new HookSystem(); });

    test('hookNames has the expected string values', () => {
        expect(hookNames).toStrictEqual({
            PRE_VERSION: 'preVersion',
            POST_VERSION: 'postVersion',
        });
    });

    test('trigger with no registered callbacks returns context unchanged', async () => {
        const ctx: HookContext = { version: '1.0.0' };
        await expect(hs.trigger('unregistered', ctx)).resolves.toBe(ctx);
    });

    test('registered callback receives context and can mutate it', async () => {
        const spy = jest.fn(async (c: HookContext) => ({ ...c, touched: true } as HookContext));
        hs.register('ev', spy);

        const result = await hs.trigger('ev', { version: 'x' });

        expect(spy).toHaveBeenCalledWith({ version: 'x' });
        expect(result).toStrictEqual({ version: 'x', touched: true });
    });

    test('multiple callbacks run sequentially in registration order', async () => {
        const order: number[] = [];
        hs.register('ev', async c => { order.push(1); return c; });
        hs.register('ev', async c => { order.push(2); return c; });

        await hs.trigger('ev', {});
        expect(order).toStrictEqual([1, 2]);
    });

    test('each callback receives the output of the previous one', async () => {
        hs.register('ev', async c => ({ ...c, a: true } as HookContext));
        hs.register('ev', async c => ({ ...c, b: true } as HookContext));

        const result = await hs.trigger('ev', { start: true } as HookContext);
        expect(result).toStrictEqual({ start: true, a: true, b: true });
    });

    test('async callbacks are awaited before the next one runs', async () => {
        hs.register('ev', async c => {
            await new Promise(r => setTimeout(r, 10));
            return { ...c, delayed: true } as HookContext;
        });

        const result = await hs.trigger('ev', {});
        expect(result).toStrictEqual({ delayed: true });
    });
});
