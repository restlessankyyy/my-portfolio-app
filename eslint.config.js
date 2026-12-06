// ESLint flat config (ESLint 10). Covers every hand-written JavaScript file in
// the repo; generated output (minified bundles, public/blog) is ignored.
const js = require('@eslint/js');
const globals = require('globals');

const shared = {
  'no-unused-vars': ['warn', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
  'no-console': 'off',
  semi: ['error', 'always'],
};

module.exports = [
  {
    ignores: ['**/node_modules/**', '**/*.min.js', 'public/blog/**', 'coverage/**', 'dist/**', '**/.terraform/**', '**/lambda-*.zip'],
  },
  js.configs.recommended,

  // Node.js: server, Lambda handler, MCP server, scripts, tests, skill scripts
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: shared,
  },

  // Browser scripts loaded with plain <script> tags
  {
    files: ['public/js/**/*.js', 'green-room/public/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, particlesJS: 'readonly', emailjs: 'readonly' },
    },
  },

  // Puppeteer page.evaluate callbacks run in the browser
  {
    files: ['.claude/skills/**/*.js', 'scripts/**/*.js', 'tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },

  // Cloudflare Worker (ES module)
  {
    files: ['green-room/terraform/cloudflare/worker/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.serviceworker },
    },
  },
];
