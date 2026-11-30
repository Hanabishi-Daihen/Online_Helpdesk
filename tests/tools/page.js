// The whole page as the server sends it: index.html with every <!--@include ui_x--> line replaced by ui_x.html
// (same rule as uiPage_() in Code.gs).
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
module.exports = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<!--@include ([\w-]+)-->/g, (m, n) => fs.readFileSync(path.join(ROOT, n + '.html'), 'utf8'));
