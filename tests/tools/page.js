// The whole page as the server sends it: index.html with every <!--@include ui_x--> line replaced by ui_x.html
// (same rule as uiPage_() in Code.gs).
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
// theme '3d' → the other sign-in theme file, like loginTheme_()
module.exports = theme => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<!--@include ([\w-]+)-->/g, (m, n) => fs.readFileSync(path.join(ROOT, (theme === '3d' && n === 'ui_login_art' ? 'ui_login_3d' : n) + '.html'), 'utf8'));
