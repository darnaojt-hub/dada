'use strict';
/** Small .xlsx writer without packages: office header, one or more tables, and a signature block. */
const zlib = require('node:zlib');
const esc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function zip(files) {
  const locals = [], centrals = []; let offset = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data), comp = zlib.deflateRawSync(data), crc = zlib.crc32(data);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(8, 8); l.writeUInt16LE(time, 10); l.writeUInt16LE(date, 12);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, name, comp); centrals.push(c, name); offset += l.length + name.length + comp.length;
  }
  const cb = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cb.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cb, e]);
}
// style indexes
const ST = { plain: 0, head: 1, title: 2, th: 3, td: 4, num: 5, bold: 6, sign: 7, small: 8, sub: 9, pct: 10 };
const al = (h, w) => `<alignment horizontal="${h}" vertical="${w ? 'top' : 'center'}"${w ? ' wrapText="1"' : ''}/>`;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0&quot;%&quot;"/></numFmts>
<fonts count="4"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="13"/><color rgb="FF006C35"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF006C35"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3F1E8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FF8FA398"/></${s}>`).join('')}<diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${al('center')}</xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${al('center')}</xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">${al('left', 1)}</xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1">${al('right', 1)}</xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">${al('center')}</xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${al('center')}</xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al('left', 1)}</xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1">${al('right', 1)}</xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** report: { title, period, widths:[...], tables:[{ caption?, head:[...], rows:[[...]], align?:['num'|'pct'|''] }] } ; set: office settings */
function build(report, set) {
  const n = report.widths.length, rows = [], merges = [];
  const push = (cells, h) => { rows.push({ cells, h }); return rows.length; };
  const wide = (v, s, h) => { const r = push([[v, s]], h); if (n > 1) merges.push(`A${r}:${col(n - 1)}${r}`); };
  wide('Republic of the Philippines', ST.head); wide('DEPARTMENT OF AGRARIAN REFORM', ST.head); wide(set.office_name, ST.head);
  if (set.office_address) wide(set.office_address, ST.small);
  push([]); wide(report.title, ST.title, 21); wide(report.period, ST.small); (report.notes || []).forEach((t) => wide(t, ST.small)); push([]);
  let headRow = 0;
  for (const t of report.tables) {
    if (t.caption) push([[t.caption, ST.bold]], 18);
    const r = push(t.head.map((h) => [h, ST.th]), 30); if (!headRow) headRow = r;
    for (const line of t.rows) push(line.map((v, i) => [v, typeof v === 'number' ? (t.align && t.align[i] === 'pct' ? ST.pct : ST.num) : ST.td]));
    if (!t.rows.length) { const q = push(t.head.map((_, i) => [i ? '' : 'No records for this period.', ST.td])); if (t.head.length > 1) merges.push(`A${q}:${col(t.head.length - 1)}${q}`); }
    push([]);
  }
  // signature block: merge columns on each side until the line is wide enough for a name
  let l = 0, w = report.widths[0]; while (w < 30 && l < n - 2) w += report.widths[++l];
  let right = n - 1; w = report.widths[n - 1]; while (w < 28 && right > l + 1) w += report.widths[--right];
  const sig = (a, b, s) => {
    const r = push(Array.from({ length: n }, (_, i) => (i <= l ? [i ? '' : a, s] : i >= right ? [i === right ? b : '', s] : ['', ST.plain])));
    if (s !== ST.bold) { if (l) merges.push(`A${r}:${col(l)}${r}`); if (right < n - 1) merges.push(`${col(right)}${r}:${col(n - 1)}${r}`); }
  };
  push([]); sig('Prepared by:', 'Noted by:', ST.bold); push([], 26); sig(set.prepared_by, set.noted_by, ST.sign); sig(set.prepared_by_position, set.noted_by_position, ST.small);

  const data = rows.map((row, i) => `<row r="${i + 1}"${row.h ? ` ht="${row.h}" customHeight="1"` : ''}>${row.cells.map(([v, s], c) => {
    const ref = col(c) + (i + 1);
    return typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : v === '' || v == null ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const sheet = `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${report.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${n > 6 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const name = esc(report.sheet.slice(0, 31));
  const defined = report.tables.length === 1 ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$${headRow}:$${headRow}</definedName></definedNames>` : '';
  return zip([
    { name: '[Content_Types].xml', data: `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: '_rels/.rels', data: `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets>${defined}</workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: STYLES }, { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ]);
}
module.exports = { build };
