import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    'shared/test/legacy/',
    'server/dist/',
    'server/public/',
    'biometrics/',
    'scripts/python/',
    'coverage/',
    'app/dist/',
    'playwright-report/',
    'test-results/',
  ]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'moment', message: 'Use Luxon on the server, Intl/date-fns in the app.' },
            {
              name: 'moment-timezone',
              message: 'Use Luxon on the server, Intl/date-fns in the app.',
            },
            { name: 'lodash', message: 'Use the standard library.' },
            { name: 'axios', message: 'Use tRPC (app) or fetch.' },
          ],
          patterns: [
            { group: ['moment/*', 'lodash/*', 'lodash.*'], message: 'Use the standard library.' },
            { group: ['@mui/*'], message: 'The app uses Tailwind and shadcn/ui.' },
          ],
        },
      ],
    },
  },
  {
    // Config files are plain JS outside any tsconfig.
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['server/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['app/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.configs.recommended],
    languageOptions: { globals: globals.browser },
  },
);
