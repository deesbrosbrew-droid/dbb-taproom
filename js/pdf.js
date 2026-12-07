// Small PDF writer: Helvetica text, lines, filled boxes, JPEG images. No outside libraries.
window.MiniPDF = (function () {
  const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const MAP = { '°': 0xB0, '—': 0x97, '–': 0x96, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '•': 0x95, '½': 0xBD, '¼': 0xBC, '¾': 0xBE, '…': 0x85, 'é': 0xE9, '×': 0xD7, '✓': 0x76 };

  function enc(str) {
    let out = '';
    for (const ch of String(str)) {
      const c = ch.charCodeAt(0);
      if (MAP[ch] !== undefined) out += String.fromCharCode(MAP[ch]);
      else if (c >= 32 && c < 127) out += ch;
      else if (c >= 160 && c < 256) out += ch;
      else if (ch === '\n' || ch === '\t') out += ' ';
      else out += '?';
    }
    return out;
  }
  function esc(s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
  function width(str, size, bold) {
    let w = 0;
    for (const ch of enc(str)) { const c = ch.charCodeAt(0); w += (c >= 32 && c < 127) ? W[c - 32] : 556; }
    return w * size / 1000 * (bold ? 1.06 : 1);
  }
  function rgb(hex) {
    const h = (hex || '#000000').replace('#', '');
    return [0, 2, 4].map(i => (parseInt(h.substr(i, 2), 16) / 255).toFixed(3)).join(' ');
  }

  function Doc(opts) {
    opts = opts || {};
    this.pw = 612; this.ph = 792; this.m = opts.margin || 40;
    this.pages = []; this.images = [];
    this.footer = opts.footer || '';
    this.newPage();
  }
  Doc.prototype.newPage = function () {
    this.cur = { ops: [] }; this.pages.push(this.cur); this.y = this.ph - this.m;
  };
  Doc.prototype.ensure = function (h) { if (this.y - h < this.m + 16) this.newPage(); };
  Doc.prototype.text = function (x, y, s, size, bold, color) {
    this.cur.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(enc(s))}) Tj ET`);
  };
  Doc.prototype.rect = function (x, y, w, h, fill, stroke) {
    if (fill) this.cur.ops.push(`${rgb(fill)} rg ${x} ${y} ${w} ${h} re f`);
    if (stroke) this.cur.ops.push(`${rgb(stroke)} RG 0.5 w ${x} ${y} ${w} ${h} re S`);
  };
  Doc.prototype.line = function (x1, y1, x2, y2, color, lw) {
    this.cur.ops.push(`${rgb(color || '#cccccc')} RG ${lw || 0.5} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  Doc.prototype.wrap = function (s, maxW, size, bold) {
    const words = String(s).split(/\s+/); const lines = []; let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (width(test, size, bold) <= maxW || !line) line = test; else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  // Flowing paragraph at the cursor.
  Doc.prototype.para = function (s, o) {
    o = o || {}; const size = o.size || 10; const lh = size * 1.3; const x = this.m + (o.indent || 0);
    const lines = this.wrap(s, (o.width || (this.pw - 2 * this.m - (o.indent || 0))), size, o.bold);
    for (const l of lines) { this.ensure(lh); this.y -= lh; this.text(x, this.y + 3, l, size, o.bold, o.color); }
    this.y -= (o.after || 0);
  };
  Doc.prototype.heading = function (s, size) {
    size = size || 14; this.ensure(size * 2.4); this.y -= size * 0.8;
    this.para(s, { size, bold: true, after: 4 });
    this.line(this.m, this.y + 2, this.pw - this.m, this.y + 2, '#999999', 0.8); this.y -= 4;
  };
  // Table: cols [{label,w}], rows [[cells]], rowStyle(i)->{color,fill,bold}
  Doc.prototype.table = function (cols, rows, rowStyle, size) {
    size = size || 9; const lh = size * 1.25; const pad = 3;
    const drawHeader = () => {
      this.ensure(lh + 2 * pad); let x = this.m;
      this.rect(this.m, this.y - lh - 2 * pad, this.pw - 2 * this.m, lh + 2 * pad, '#e8e2d6');
      for (const c of cols) { this.text(x + pad, this.y - lh - pad + 3, c.label, size, true); x += c.w; }
      this.y -= lh + 2 * pad;
    };
    drawHeader();
    rows.forEach((r, i) => {
      const st = (rowStyle && rowStyle(i, r)) || {};
      const cells = r.map((v, j) => this.wrap(v == null ? '' : String(v), cols[j].w - 2 * pad, size, st.bold));
      const h = Math.max(...cells.map(c => c.length)) * lh + 2 * pad;
      if (this.y - h < this.m + 16) { this.newPage(); drawHeader(); }
      if (st.fill) this.rect(this.m, this.y - h, this.pw - 2 * this.m, h, st.fill);
      let x = this.m;
      cells.forEach((lines, j) => {
        lines.forEach((l, li) => this.text(x + pad, this.y - pad - (li + 1) * lh + 3, l, size, st.bold, (st.colColor && st.colColor[j]) || st.color));
        x += cols[j].w;
      });
      this.y -= h; this.line(this.m, this.y, this.pw - this.m, this.y, '#dddddd');
    });
    this.y -= 6;
  };
  // JPEG from a data URL
  Doc.prototype.image = function (dataUrl, x, y, w, h) {
    const b64 = dataUrl.split(',')[1]; const bin = atob(b64);
    let i = 2, iw = 0, ih = 0;
    while (i < bin.length) {
      if (bin.charCodeAt(i) !== 0xFF) { i++; continue; }
      const mk = bin.charCodeAt(i + 1); const len = (bin.charCodeAt(i + 2) << 8) + bin.charCodeAt(i + 3);
      if (mk >= 0xC0 && mk <= 0xC3) { ih = (bin.charCodeAt(i + 5) << 8) + bin.charCodeAt(i + 6); iw = (bin.charCodeAt(i + 7) << 8) + bin.charCodeAt(i + 8); break; }
      i += 2 + len;
    }
    const name = 'Im' + (this.images.length + 1);
    this.images.push({ name, bin, iw, ih });
    this.cur.ops.push(`q ${w} 0 0 ${h} ${x} ${y} cm /${name} Do Q`);
  };
  Doc.prototype.output = function () {
    const objs = []; const add = s => { objs.push(s); return objs.length; };
    const catalog = add(null), pagesObj = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const imgRefs = this.images.map(im => `/${im.name} ${add(`<< /Type /XObject /Subtype /Image /Width ${im.iw} /Height ${im.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bin.length} >>\nstream\n${im.bin}\nendstream`)} 0 R`).join(' ');
    const kids = [];
    this.pages.forEach((p, i) => {
      if (this.footer) {
        const t = `${this.footer}   |   Page ${i + 1} of ${this.pages.length}`;
        p.ops.push(`BT /F1 8 Tf 0.4 0.4 0.4 rg ${this.m} 22 Td (${esc(enc(t))}) Tj ET`);
      }
      const content = p.ops.join('\n');
      const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${this.pw} ${this.ph}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${imgRefs} >> >> /Contents ${c} 0 R >>`));
    });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
    return new Blob([bytes], { type: 'application/pdf' });
  };
  return { Doc, width };
})();
