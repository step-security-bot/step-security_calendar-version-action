import { formatCalverDate, CalverFormatter, ValidationError, validateInputs, VersionGenerator } from '../src/versioning';

// ── formatCalverDate ──────────────────────────────────────────────────────────

const REF = new Date('2024-01-28');

describe('formatCalverDate', () => {
    describe.each([
        ['full year',            'YYYY', '2024'],
        ['short year',           'YY',   '24'],
        ['zero-padded short yr', '0Y',   '24'],
        ['month unpadded',       'MM',   '1'],
        ['month padded',         '0M',   '01'],
        ['week unpadded',        'WW',   '5'],
        ['week padded',          '0W',   '05'],
        ['day unpadded',         'DD',   '28'],
        ['day padded',           '0D',   '28'],
    ])('%s token', (_label, token, expected) => {
        test(`${token} → ${expected}`, () => {
            expect(formatCalverDate(REF, token)).toBe(expected);
        });
    });

    test('combined tokens with separators', () => {
        expect(formatCalverDate(REF, 'YYYY.0M.0D')).toBe('2024.01.28');
        expect(formatCalverDate(REF, 'YYYY-MM-DD')).toBe('2024-1-28');
        expect(formatCalverDate(REF, 'YYYY/0M/0D')).toBe('2024/01/28');
    });

    test('literal prefix is preserved', () => {
        expect(formatCalverDate(REF, 'release-YYYY.0M.0D')).toBe('release-2024.01.28');
    });

    test('repeated token appears twice', () => {
        expect(formatCalverDate(REF, 'YYYY-YYYY')).toBe('2024-2024');
    });

    describe('year edge cases', () => {
        test('year 2000 short forms', () => {
            const y2k = new Date('2000-01-01');
            expect(formatCalverDate(y2k, 'YY')).toBe('0');
            expect(formatCalverDate(y2k, '0Y')).toBe('00');
            expect(formatCalverDate(y2k, 'YYYY')).toBe('2000');
        });
    });

    describe('month edge cases', () => {
        test('single-digit month', () => {
            const march = new Date('2024-03-01');
            expect(formatCalverDate(march, 'MM')).toBe('3');
            expect(formatCalverDate(march, '0M')).toBe('03');
        });

        test('december (double digit)', () => {
            const dec = new Date('2024-12-01');
            expect(formatCalverDate(dec, 'MM')).toBe('12');
            expect(formatCalverDate(dec, '0M')).toBe('12');
        });
    });

    describe('week edge cases', () => {
        test('first ISO week of year', () => {
            const jan1 = new Date('2024-01-01');
            expect(formatCalverDate(jan1, 'WW')).toBe('1');
            expect(formatCalverDate(jan1, '0W')).toBe('01');
        });

        test('last day of year wraps to week 1', () => {
            const dec31 = new Date('2024-12-31');
            expect(formatCalverDate(dec31, 'WW')).toBe('1');
            expect(formatCalverDate(dec31, '0W')).toBe('01');
        });
    });

    describe('day edge cases', () => {
        test('first day of month', () => {
            const first = new Date('2024-01-01');
            expect(formatCalverDate(first, 'DD')).toBe('1');
            expect(formatCalverDate(first, '0D')).toBe('01');
        });

        test('last day of month', () => {
            const last = new Date('2024-01-31');
            expect(formatCalverDate(last, 'DD')).toBe('31');
            expect(formatCalverDate(last, '0D')).toBe('31');
        });
    });

    test('CalverFormatter.formatDate is the same function', () => {
        expect(CalverFormatter.formatDate(REF, 'YYYY.0M')).toBe(formatCalverDate(REF, 'YYYY.0M'));
    });
});

// ── validateInputs ────────────────────────────────────────────────────────────

describe('validateInputs', () => {
    test('returns true for valid inputs', () => {
        expect(validateInputs('%NOW%.%MICRO%', 'YYYY.0M')).toBe(true);
    });

    test('throws ValidationError when %NOW% is absent', () => {
        expect(() => validateInputs('%MICRO%', 'YYYY')).toThrow(ValidationError);
        expect(() => validateInputs('%MICRO%', 'YYYY')).toThrow('Format must include %NOW% placeholder');
    });
});

// ── VersionGenerator ──────────────────────────────────────────────────────────

describe('VersionGenerator', () => {
    const mk = (fmt: string, dateFmt: string) => new VersionGenerator(fmt, dateFmt);

    describe('generatePattern', () => {
        test.each([
            ['%NOW%-%MICRO%',    'YYYY.0M.0D', new Date('2024-01-28'), '2024.01.28-%MICRO%'],
            ['%NOW%',           'YY.0M',       new Date('2024-01-28'), '24.01'],
            ['%NOW%.%MICRO%',   'YYYY.MM',     new Date('2024-01-28'), '2024.1.%MICRO%'],
            ['%NOW%.1.%MICRO%', 'YYYY',        new Date('2024-01-28'), '2024.1.%MICRO%'],
            ['%NOW%.%MICRO%',   'YYYY.0W',     new Date('2024-01-28'), '2024.05.%MICRO%'],
        ])('%s with %s', (fmt, dateFmt, date, expected) => {
            expect(mk(fmt, dateFmt).generatePattern(date)).toBe(expected);
        });
    });

    describe('findHighestCount', () => {
        const gen = mk('%NOW%-%MICRO%', 'YYYY.0M.0D');

        test('returns -1 when no tags match the pattern', () => {
            expect(gen.findHighestCount(['invalid', '2023.01.28-0'], '2024.01.28-%MICRO%')).toBe(-1);
        });

        test('picks the highest counter across matching tags', () => {
            const tags = ['2024.01.28-0', '2024.01.28-1', '2024.01.28-2'];
            expect(gen.findHighestCount(tags, '2024.01.28-%MICRO%')).toBe(2);
        });

        test('ignores tags from other dates or prefixed with v', () => {
            const tags = ['2024.01.28-1', 'invalid', '2024.01.28-2', '2024.01.27-5', 'v2024.01.28-0'];
            expect(gen.findHighestCount(tags, '2024.01.28-%MICRO%')).toBe(2);
        });

        test('ElementaryOS-style dot-separated counter', () => {
            const tags = ['2024.1.0', '2024.1.1', '2024.1.2'];
            expect(mk('%NOW%.%MICRO%', 'YYYY.MM').findHighestCount(tags, '2024.1.%MICRO%')).toBe(2);
        });
    });

    describe('generate', () => {
        test.each([
            ['no existing tags starts at 0',         '%NOW%-%MICRO%', 'YYYY.0M.0D', new Date('2024-01-28'), [],                        -1, '2024.01.28-0'],
            ['increments past highest existing tag', '%NOW%-%MICRO%', 'YYYY.0M.0D', new Date('2024-01-28'), ['2024.01.28-0','2024.01.28-1'], -1, '2024.01.28-2'],
            ['uses cachedCount when >= 0',           '%NOW%-%MICRO%', 'YYYY.0M.0D', new Date('2024-01-28'), [],                         5, '2024.01.28-6'],
            ['ElementaryOS format',                  '%NOW%.%MICRO%', 'YYYY.MM',    new Date('2024-01-28'), ['2024.1.0','2024.1.1'],    -1, '2024.1.2'],
            ['Ubuntu format (no micro)',              '%NOW%',         'YY.0M',      new Date('2024-01-28'), [],                        -1, '24.01'],
            ['API versioning with fixed minor',      '%NOW%.1.%MICRO%','YYYY',       new Date('2024-01-28'), ['2024.1.0'],               -1, '2024.1.1'],
            ['custom release-build format',          'release-%NOW%-build-%MICRO%', 'YY.0M', new Date('2024-01-28'), [],               -1, 'release-24.01-build-0'],
            ['pre-release suffix',                   '%NOW%-%MICRO%-beta', 'YYYY.0M.0D', new Date('2024-01-28'), [],                   -1, '2024.01.28-0-beta'],
        ])('%s', (_label, fmt, dateFmt, date, tags, cachedCount, expected) => {
            expect(mk(fmt, dateFmt).generate({ date, tags, cachedCount })).toBe(expected);
        });
    });
});
