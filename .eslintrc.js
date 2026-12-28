module.exports = {
  root: true,
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: [
    'dist/',
    'node_modules/',
    'coverage/',
    '*.js',
    'apps/',
  ],
  overrides: [
    {
      files: ['src/**/*.ts', 'packages/**/*.ts', 'scripts/**/*.ts'],
      parser: '@typescript-eslint/parser',
      parserOptions: {
        sourceType: 'module',
      },
      plugins: ['@typescript-eslint'],
      extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
      rules: {
        // Preserve the accepted v6 lint policy when extending the v8 preset.
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/no-unused-vars': 'off',
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-require-imports': 'off',
        // The v6 ban-types exemption covers these v8 replacement rules.
        '@typescript-eslint/no-empty-object-type': 'off',
        '@typescript-eslint/no-unsafe-function-type': 'off',
        '@typescript-eslint/no-wrapper-object-types': 'off',
        // These recommendations were outside the accepted v6 rule set.
        '@typescript-eslint/no-unused-expressions': 'off',
        '@typescript-eslint/prefer-namespace-keyword': 'off',
        // Keep the inherited core checks omitted by the v8 preset.
        'no-class-assign': 'error',
        'no-with': 'error',
        // Keep the v6 TypeScript-aware precision check active.
        'no-loss-of-precision': 'off',
        '@typescript-eslint/no-loss-of-precision': 'error',
      },
    },
  ],
};

