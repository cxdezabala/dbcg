// Compila argos2/app.jsx -> argos2/app.js con el Babel ya incluido en vendor/.
// `--check` falla si app.js no corresponde al código fuente.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const Babel = require('../vendor/babel-standalone-7.23.5.min.js');
const src = fs.readFileSync(path.join(root, 'argos2/app.jsx'), 'utf8'), out = path.join(root, 'argos2/app.js');
const code = '// Generado por scripts/argos2-build.js a partir de app.jsx. No editar.\n' + Babel.transform(src, { presets: [['react', { runtime: 'classic' }]], comments: false }).code + '\n';
if (process.argv[2] === '--check') { if (fs.readFileSync(out, 'utf8') !== code) { console.error('argos2/app.js está desactualizado: npm run build:argos2'); process.exit(1); } }
else { fs.writeFileSync(out, code); console.log('argos2/app.js', code.length, 'bytes'); }
