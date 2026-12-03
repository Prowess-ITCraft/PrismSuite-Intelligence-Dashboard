const fs = require('fs');
const path = require('path');
const source = require('../data/certin/source-extract.json');
const outPath = path.resolve(__dirname, '../data/certin/directory.json');
const clean = (s) => String(s || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
const section = (text, start, end) => { const a = text.search(start); if (a < 0) return ''; const tail = text.slice(a); const b = end ? tail.search(end) : -1; return (b < 0 ? tail : tail.slice(0, b)).trim(); };
function numberValue(raw) { const value = clean(raw).replace(/^[\-–—]+/, '').trim(); if (/^(nil|n\/a|not applicable)$/i.test(value)) return { numericValue: 0, qualifier: 'exact' }; const m = value.match(/(\d[\d,]*(?:\.\d+)?)/); if (!m) return { numericValue: null, qualifier: 'not_numeric' }; const n = Number(m[1].replace(/,/g, '')); return { numericValue: n, qualifier: /\+/.test(value) ? 'at_least' : /</.test(value) ? 'less_than' : /\bapprox(?:imately)?\b|~/.test(value) ? 'approximate' : 'exact' }; }
function parseMetrics(text, heading, endHeading, group) {
  const part = section(text, heading, endHeading); const rows = [];
  for (const line of part.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:[•\-]\s*)?(.{2,120}?)\s*:\s*(.*?)\s*$/);
    if (!match) continue;
    let category = clean(match[1]).replace(/^\d+\.\s*/, '').replace(/[;,.]+$/, '');
    const rawValue = clean(match[2]).replace(/[;,.]+$/, '');
    if (!category || !rawValue || /reporting period/i.test(category)) continue;
    const parsed = numberValue(rawValue);
    rows.push({ group, category, rawValue, ...parsed });
  }
  return rows;
}
function parseCapability(text) {
  const part = section(text, /^3\.\s*Capability to audit/im, /^4\.\s*Information Security Audits carried out/im);
  return part.split(/\r?\n/).map((line) => {
    const cleaned = clean(line.replace(/^[•o\-]\s*/, ''));
    const m = cleaned.match(/^(.+?)\s*(?:\(Y\/N\)|\(Yes\/No\))\s*:?\s*(Yes|No)\b(.*)$/i);
    return m ? { category: clean(m[1]).replace(/[,:;]+$/, ''), value: m[2].toLowerCase(), note: clean(m[3]) || null } : null;
  }).filter(Boolean);
}
function parseProfile(profile) {
  const text = profile.rawText;
  const nameMatch = text.match(/\n\s*M\/s\s+([^\r\n]+)/i);
  const name = clean(nameMatch?.[1] || `Source profile ${profile.sourceIndex}`);
  const locations = section(text, /^1\.\s*Name\s*&\s*location/im, /^2\.\s*Carrying out Information Security Audits since/im).replace(/^1\.\s*Name\s*&\s*location[^\n]*\n?/i, '');
  const sinceMatch = text.match(/2\.\s*Carrying out Information Security Audits since\s*:\s*([^\r\n]+)/i);
  const tools = section(text, /^9\.\s*List of Information Security Audit Tools used/im, /^10\.\s*Outsourcing of Project/im).replace(/^9\.\s*List of Information Security Audit Tools used[^\n]*\n?/i, '').trim();
  const twelveMonths = parseMetrics(text, /^4\.\s*Information Security Audits carried out in last 12 Months\s*:/im, /^5\.\s*Number of audits in last 12 months/im, 'sector');
  const auditTypes = parseMetrics(text, /^5\.\s*Number of audits in last 12 months[^\n]*\n?/im, /^6\.\s*Technical manpower deployed/im, 'audit_type');
  const periodMatch = text.match(/Reporting period\s*:\s*([^\r\n)]+)/i);
  return {
    sourceIndex: profile.sourceIndex, name, locationRaw: clean(locations), legalForm: /\bLLP\b/i.test(name) ? 'LLP' : /\bPrivate\b|\bPvt\b/i.test(name) ? 'Private limited' : /\bLimited\b/i.test(name) || /\bLtd\b/i.test(name) ? 'Limited' : 'Other / unspecified',
    auditsSince: clean(sinceMatch?.[1]) || null, reportingPeriod: clean(periodMatch?.[1]) || null,
    capabilities: parseCapability(text), last12MonthsBySector: twelveMonths, last12MonthsByType: auditTypes,
    toolsRaw: tools || null, hasToolDisclosure: Boolean(tools),
    sourceHeading: 'Snapshot of skills and competence of CERT-In empanelled Information Security Auditing Organisation'
  };
}
const organisations = source.profiles.map(parseProfile);
const allMetrics = organisations.flatMap((org) => [...org.last12MonthsBySector, ...org.last12MonthsByType]);
const allCapabilities = organisations.flatMap((org) => org.capabilities);
const result = {
  source: { file: 'Empanel_org.pdf', profileCount: source.profileCount, extractedAt: source.extractedAt, freshnessNote: 'PDF snapshot; verify current empanelment against CERT-In before engagement.', monthlyHistoryAvailable: false },
  summary: { organisations: organisations.length, organisationsWithSectorAuditTotals: new Set(organisations.filter((o) => o.last12MonthsBySector.length).map((o) => o.sourceIndex)).size, organisationsWithAuditTypeTotals: new Set(organisations.filter((o) => o.last12MonthsByType.length).map((o) => o.sourceIndex)).size, organisationsWithToolDisclosure: organisations.filter((o) => o.hasToolDisclosure).length, capabilityCategories: [...new Set(allCapabilities.map((c) => c.category))].sort(), sectorCategories: [...new Set(allMetrics.filter((m) => m.group === 'sector').map((m) => m.category))].sort(), auditTypeCategories: [...new Set(allMetrics.filter((m) => m.group === 'audit_type').map((m) => m.category))].sort() }, organisations
};
fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
console.log(`Prepared ${organisations.length} organisation records: ${result.summary.organisationsWithSectorAuditTotals} sector totals, ${result.summary.organisationsWithAuditTypeTotals} audit-type totals, ${result.summary.organisationsWithToolDisclosure} tool disclosures.`);
