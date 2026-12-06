#!/usr/bin/env node
/**
 * Minify a CSS file with clean-css (level 1, same as the clean-css-cli default).
 * Replaces clean-css-cli, whose glob@7 dependency carried a Dependabot advisory.
 *
 * Usage: node scripts/minify-css.js <input.css> <output.css>
 */
const fs = require('fs');
const CleanCSS = require('clean-css');

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: minify-css.js <input.css> <output.css>');
  process.exit(1);
}

const result = new CleanCSS({ level: 1 }).minify(fs.readFileSync(input, 'utf8'));
if (result.errors.length) {
  console.error(result.errors.join('\n'));
  process.exit(1);
}
result.warnings.forEach((w) => console.warn(w));
fs.writeFileSync(output, result.styles);
console.log(`${output}: ${result.stats.originalSize} -> ${result.stats.minifiedSize} bytes`);
