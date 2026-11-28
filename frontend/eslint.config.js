// Config ESLint: quy tắc lint code, kiểm soát style, phát hiện lỗi sớm.

// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Vitest exposes only conditional exports; the default resolver cannot see it.
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^vitest$'] }],
    },
  },
]);
