const fs = require('fs');
const path = require('path');
const { PDFParse } = require('pdf-parse');
(async () => {
  const pdfPath = path.resolve(__dirname, '../data/certin/Empanel_org.pdf');
  const outPath = path.resolve(__dirname, '../data/certin/source-extract.json');
  const parser = new PDFParse({ data: fs.readFileSync(pdfPath) });
  let text;
  try { text = (await parser.getText()).text; } finally { await parser.destroy(); }
  const marker = /Snapshot of skills and competence of CERT-In empanelled\s+Information Security Auditing Organisation/gi;
  const starts = [...text.matchAll(marker)].map((match) => match.index);
  const profiles = starts.map((start, index) => ({ sourceIndex: index + 1, rawText: text.slice(start, starts[index + 1] ?? text.length).trim() }));
  fs.writeFileSync(outPath, JSON.stringify({ sourceFile: 'Empanel_org.pdf', extractedAt: new Date().toISOString(), profileCount: profiles.length, profiles }, null, 2), 'utf8');
  console.log(`Extracted ${profiles.length} profile text blocks to ${outPath}`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
