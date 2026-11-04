/** @type {import('prettier').Config} */
export default {
  singleQuote: true,
  printWidth: 100,
  trailingComma: 'all',
  overrides: [
    {
      files: 'app/**',
      options: { plugins: ['prettier-plugin-tailwindcss'] },
    },
  ],
};
