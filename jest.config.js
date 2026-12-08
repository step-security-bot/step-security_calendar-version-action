/** @type {import('ts-jest').JestConfigWithTsJest} */
const config = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    testMatch: ['**/__tests__/**/*.test.ts'],
    moduleNameMapper: {
        '^@actions/core$': '<rootDir>/__mocks__/@actions/core.js',
    },

    clearMocks: true,
    resetMocks: true,
    restoreMocks: true,
};

module.exports = config;
