// Argos — lector mínimo de hojas de cálculo (.xlsx y .csv) sin dependencias.
// Un .xlsx es un ZIP con XML: se leen el directorio central, se descomprimen
// (deflate-raw, con DecompressionStream) sharedStrings y la primera hoja, y se
// devuelve una matriz de filas. Suficiente para importar listados de empresas;
// no interpreta fórmulas ni formatos (usa el valor guardado en la celda).
// UMD: window.ArgosXlsx en el navegador, module.exports en Node (tests).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArgosXlsx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function unzipIndex(bytes) {
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('No es un archivo .xlsx válido');
    var n = u16(bytes, eocd + 10), off = u32(bytes, eocd + 16), files = {};
    var dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      if (u32(bytes, off) !== 0x02014b50) break;
      var method = u16(bytes, off + 10), csize = u32(bytes, off + 20);
      var nlen = u16(bytes, off + 28), xlen = u16(bytes, off + 30), clen = u16(bytes, off + 32);
      var local = u32(bytes, off + 42);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nlen));
      files[name] = { method: method, csize: csize, local: local };
      off += 46 + nlen + xlen + clen;
    }
    return files;
  }

  async function readEntry(bytes, e) {
    var nlen = u16(bytes, e.local + 26), xlen = u16(bytes, e.local + 28);
    var start = e.local + 30 + nlen + xlen;
    var data = bytes.subarray(start, start + e.csize);
    if (e.method === 0) return new TextDecoder().decode(data);
    if (e.method !== 8) throw new Error('Compresión no soportada en el .xlsx');
    var ds = new DecompressionStream('deflate-raw');
    var out = new Blob([data]).stream().pipeThrough(ds);
    return await new Response(out).text();
  }

  function decodeXml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(+d); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&amp;/g, '&');
  }
  // Texto de un nodo <si> o <is>: concatena todos los <t> (incluye texto enriquecido).
  function textOf(xml) {
    var out = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m;
    while ((m = re.exec(xml))) out += m[1];
    return decodeXml(out);
  }
  function colIndex(ref) {
    var letters = /^[A-Z]+/.exec(ref)[0], n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  function parseSheet(xml, shared) {
    var rows = [], rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g, rm;
    while ((rm = rowRe.exec(xml))) {
      var row = [], cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm;
      while ((cm = cellRe.exec(rm[1]))) {
        var attrs = cm[1], inner = cm[2] || '';
        var ref = /\br="([A-Z]+\d+)"/.exec(attrs), t = /\bt="(\w+)"/.exec(attrs);
        var type = t ? t[1] : 'n', v = /<v>([\s\S]*?)<\/v>/.exec(inner), val = null;
        if (type === 's') val = v ? shared[+v[1]] : null;
        else if (type === 'inlineStr') val = textOf(inner);
        else if (type === 'str' || type === 'e') val = v ? decodeXml(v[1]) : null;
        else if (type === 'b') val = v ? v[1] === '1' : null;
        else val = v ? Number(v[1]) : null;
        row[ref ? colIndex(ref[1]) : row.length] = val;
      }
      for (var i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
      rows.push(row);
    }
    return rows;
  }

  async function readXlsx(buffer) {
    var bytes = new Uint8Array(buffer);
    var files = unzipIndex(bytes);
    var shared = [];
    if (files['xl/sharedStrings.xml']) {
      var sx = await readEntry(bytes, files['xl/sharedStrings.xml']), re = /<si>([\s\S]*?)<\/si>/g, m;
      while ((m = re.exec(sx))) shared.push(textOf(m[1]));
    }
    // Primera hoja según workbook.xml y sus relaciones; si no, sheet1.xml.
    var path = 'xl/worksheets/sheet1.xml';
    try {
      var wb = await readEntry(bytes, files['xl/workbook.xml']);
      var rels = await readEntry(bytes, files['xl/_rels/workbook.xml.rels']);
      var first = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb);
      if (first) {
        var rel = new RegExp('<Relationship\\b[^>]*Id="' + first[1] + '"[^>]*Target="([^"]+)"').exec(rels) ||
          new RegExp('<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="' + first[1] + '"').exec(rels);
        if (rel) path = rel[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/');
      }
    } catch (e) { /* estructura mínima: sheet1 */ }
    if (!files[path]) throw new Error('No se encuentra la hoja de datos en el .xlsx');
    return parseSheet(await readEntry(bytes, files[path]), shared);
  }

  // CSV con separador «,» o «;» (detectado en la cabecera) y comillas dobles.
  function readCsv(text) {
    var t = text.replace(/^\uFEFF/, '');
    var head = t.slice(0, t.indexOf('\n') >= 0 ? t.indexOf('\n') : t.length);
    var sep = (head.split(';').length > head.split(',').length) ? ';' : ',';
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (q) {
        if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && t[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }

  return { readXlsx: readXlsx, readCsv: readCsv };
});
