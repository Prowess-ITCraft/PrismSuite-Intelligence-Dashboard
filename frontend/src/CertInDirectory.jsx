import { useEffect, useMemo, useState } from 'react';
import { Building2, Search, MapPin, ShieldCheck, Wrench, FileText, CircleHelp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import './CertInDirectory.css';

const API = 'http://localhost:4000/api/certin-directory';
const asDisplay = (value) => value === null || value === undefined || value === '' ? 'Not stated in PDF' : value;
function Metric({ icon: Icon, label, value, note }) { return <article className="certin-kpi"><span className="certin-kpi-icon"><Icon size={18}/></span><div><small>{label}</small><strong>{value}</strong><span>{note}</span></div></article>; }
function ChartPanel({ title, subtitle, data, color, labelKey = 'category', valueKey = 'count' }) {
  return <section className="certin-panel"><header><h3>{title}</h3><p>{subtitle}</p></header>{data.length ? <div className="certin-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} layout="vertical" margin={{ top: 4, right: 22, left: 5, bottom: 4 }}><CartesianGrid horizontal={false} stroke="#edf0f5"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#78849a', fontSize: 11 }}/><YAxis type="category" dataKey={labelKey} width={170} axisLine={false} tickLine={false} tick={{ fill: '#4e5c77', fontSize: 11 }}/><Tooltip formatter={(v) => [v, 'PDF-reported lower-bound total']}/><Bar dataKey={valueKey} fill={color} radius={[0,5,5,0]} maxBarSize={17}/></BarChart></ResponsiveContainer></div> : <p className="certin-empty">No usable values reported for this chart.</p>}</section>;
}
export default function CertInDirectory() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  useEffect(() => { let alive = true; fetch(API).then((r) => { if (!r.ok) throw new Error('Directory data is unavailable'); return r.json(); }).then((json) => { if (alive) setData(json); }).catch((e) => { if (alive) setError(e.message); }); return () => { alive = false; }; }, []);
  const organisations = data?.organisations || [];
  const visible = useMemo(() => { const q = query.trim().toLowerCase(); return organisations.filter((org) => !q || `${org.name} ${org.locationRaw} ${org.legalForm}`.toLowerCase().includes(q)); }, [organisations, query]);
  const capabilityData = useMemo(() => {
    const stats = new Map();
    for (const org of organisations) for (const item of org.capabilities || []) { const row = stats.get(item.category) || { category: item.category, count: 0 }; if (item.value === 'yes') row.count += 1; stats.set(item.category, row); }
    return [...stats.values()].sort((a,b) => b.count-a.count).slice(0, 15);
  }, [organisations]);
  const sectorData = useMemo(() => aggregate(organisations, 'last12MonthsBySector'), [organisations]);
  const auditTypeData = useMemo(() => aggregate(organisations, 'last12MonthsByType'), [organisations]);
  const toolsOrgs = useMemo(() => organisations.filter((o) => o.toolsRaw), [organisations]);
  if (error) return <div className="certin-page"><div className="certin-alert"><strong>Directory data could not be loaded.</strong><span>{error}. Start the PrismSuite backend and retry.</span></div></div>;
  if (!data) return <div className="certin-page"><div className="certin-loading">Loading CERT-In directory snapshot…</div></div>;
  return <div className="certin-page">
    <header className="certin-heading"><div><span className="certin-eyebrow">INDIA SME OBSERVATORY / AUDIT ECOSYSTEM</span><h1>CERT-In auditor directory</h1><p>Explore organisation profiles and audit information extracted from Empanel_org.pdf.</p></div><span className="certin-source-chip"><FileText size={15}/> PDF snapshot</span></header>
    <div className="certin-freshness"><strong>PDF snapshot, not live verification.</strong> Confirm an organisation’s current empanelment with CERT-In before engagement. Audit figures are reported by organisations in the source PDF; qualifiers such as “+” and “Nil” are preserved.</div>
    <div className="certin-meta"><span><b>Source:</b> {data.source.file}</span><span><b>Profiles:</b> {data.source.profileCount}</span><span><b>Monthly history:</b> Not provided consistently</span><span><b>View:</b> Source-backed directory, not auditor rankings</span></div>
    <section className="certin-kpi-grid"><Metric icon={Building2} label="Organisation profiles" value={data.summary.organisations} note="Profiles extracted from the PDF"/><Metric icon={MapPin} label="Sector audit totals" value={data.summary.organisationsWithSectorAuditTotals} note="Profiles with 12-month sector data"/><Metric icon={ShieldCheck} label="Audit categories" value={data.summary.capabilityCategories.length} note="Categories appearing in the source"/><Metric icon={Wrench} label="Tool disclosures" value={data.summary.organisationsWithToolDisclosure} note="Profiles with tools listed"/></section>
    <section className="certin-section"><div className="certin-section-title"><span>01</span><div><h2>Organisation directory</h2><p>{visible.length} of {organisations.length} organisations match. Location text is kept as it appears in the profile.</p></div></div><div className="certin-table-panel"><div className="certin-table-toolbar"><label><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search organisation, location or form"/></label><span>{visible.length} records</span></div><div className="certin-table-scroll"><table><thead><tr><th>Organisation</th><th>Profile location</th><th>Form</th><th>Audit data</th><th>Record</th></tr></thead><tbody>{visible.map((org) => <tr key={org.sourceIndex}><td><strong>{org.name}</strong><small>Source profile {org.sourceIndex} · PDF snapshot</small></td><td>{asDisplay(org.locationRaw)}</td><td>{org.legalForm}</td><td>{org.last12MonthsBySector.length ? '12-month totals listed' : 'No totals listed'}</td><td><button className="certin-detail-button" onClick={() => setSelected(selected?.sourceIndex === org.sourceIndex ? null : org)}>{selected?.sourceIndex === org.sourceIndex ? 'Close' : 'Details'}</button></td></tr>)}{visible.length === 0 && <tr><td colSpan="5" className="certin-empty-row">No matching organisations.</td></tr>}</tbody></table></div></div>{selected && <OrgDetail org={selected}/>}</section>
    <section className="certin-section"><div className="certin-section-title"><span>02</span><div><h2>Audit capability by type</h2><p>Number of profiles that marked each capability “Yes”; this counts profile responses, not audited projects.</p></div></div><ChartPanel title="Reported capabilities" subtitle="Organisation profiles answering Yes" data={capabilityData} color="#0b907b"/></section>
    <section className="certin-section"><div className="certin-section-title"><span>03</span><div><h2>Audits reported in the last 12 months</h2><p>Sector totals and audit categories are taken from each profile. This PDF does not provide a consistent month-by-month series.</p></div></div><div className="certin-chart-grid"><ChartPanel title="By sector" subtitle="Government, PSU and private sector totals" data={sectorData} color="#4779cf"/><ChartPanel title="By audit category" subtitle="Reported category totals across profiles" data={auditTypeData} color="#7654c9"/></div><p className="certin-method"><CircleHelp size={14}/> Chart totals interpret “N+” as a lower bound of N and “Nil” as 0. Each organisation’s original value and reporting period remain visible in Details.</p></section>
    <section className="certin-section"><div className="certin-section-title"><span>04</span><div><h2>Tools used by organisations</h2><p>Tool disclosures are shown from the source profile. Open a record to read the submitted list as extracted.</p></div></div><div className="certin-tool-summary"><Wrench size={20}/><div><strong>{toolsOrgs.length}</strong><span>organisations disclosed an audit-tool list</span></div><span className="certin-tool-caveat">The PDF tool tables do not extract into consistent columns, so tools are kept with each organisation instead of assigning unverified categories.</span></div><div className="certin-tool-list">{toolsOrgs.map((org) => <button key={org.sourceIndex} onClick={() => setSelected(org)}><span>{org.name}</span><small>View tools</small></button>)}</div></section>
    <footer className="certin-footer">Source: {data.source.file} · PDF snapshot; no independent current-status verification.</footer>
  </div>;
}
function aggregate(organisations, key) {
  const stats = new Map();
  for (const org of organisations) for (const metric of org[key] || []) {
    if (metric.numericValue === null) continue;
    const category = metric.category.replace(/[;,.]+$/, '').trim();
    if (/^total\b/i.test(category)) continue;
    const normalized = category.toLowerCase();
    const row = stats.get(normalized) || { category, count: 0, profiles: 0 };
    row.count += metric.numericValue; row.profiles += 1; stats.set(normalized, row);
  }
  return [...stats.values()].sort((a,b) => b.count-a.count).slice(0, 16);
}
function OrgDetail({ org }) {
  const renderMetrics = (items) => items.length ? <ul>{items.map((item, index) => <li key={`${item.category}-${index}`}><span>{item.category}</span><strong title={`Parsed lower-bound value: ${item.numericValue ?? 'not numeric'} (${item.qualifier})`}>{item.rawValue}</strong></li>)}</ul> : <p className="certin-muted">No values found in this section of the profile.</p>;
  return <div className="certin-detail"><header><div><h3>{org.name}</h3><p>{asDisplay(org.locationRaw)}{org.auditsSince ? ` · Auditing since ${org.auditsSince}` : ''}</p></div>{org.reportingPeriod && <span>Reporting period: {org.reportingPeriod}</span>}</header><div className="certin-detail-grid"><section><h4>Last 12 months by sector</h4>{renderMetrics(org.last12MonthsBySector)}</section><section><h4>Last 12 months by audit type</h4>{renderMetrics(org.last12MonthsByType)}</section><section><h4>Capabilities</h4>{org.capabilities.length ? <ul>{org.capabilities.map((item,index) => <li key={`${item.category}-${index}`}><span>{item.category}</span><strong>{item.value}{item.note ? ` · ${item.note}` : ''}</strong></li>)}</ul> : <p className="certin-muted">No capabilities extracted.</p>}</section><section><h4>Audit tools listed</h4><pre>{org.toolsRaw || 'No tool list found in this profile.'}</pre></section></div><p className="certin-detail-source">Source profile {org.sourceIndex} in Empanel_org.pdf. Values and spellings are transcribed from the PDF snapshot.</p></div>;
}
