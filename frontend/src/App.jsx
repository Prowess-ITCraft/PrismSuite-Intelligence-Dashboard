import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, Building2, Check,
  CircleHelp, Database, FileText, Layers3, LayoutDashboard, Monitor,
  Network, Router, Server, Shield, ShieldAlert, Sparkles, Wifi, Workflow,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { dashboardData as fallbackDashboardData, severityFromCvss } from "./data/dashboardData";
import "./App.css";
import CertInDirectory from "./CertInDirectory";

const iconByName = { monitor: Monitor, router: Router, network: Network, server: Server, database: Database, shield: Shield, layers: Layers3, wifi: Wifi, antivirus: Shield, eps: Shield };
function proposedIconFor(category) {
  const value = String(category || '').toLowerCase();
  if (/endpoint|security|license|sanitization/.test(value)) return Shield;
  if (/router/.test(value)) return Router;
  if (/switch/.test(value)) return Network;
  if (/server/.test(value)) return Server;
  if (/backup|storage|phoenix|odr/.test(value)) return Database;
  if (/computer|desktop|hardware/.test(value)) return Monitor;
  if (/firewall/.test(value)) return Shield;
  return Boxes;
}
const stageInfo = [
  { id: "existing", title: "Existing", source: "IT AUDIT REPORTS", icon: Workflow, tone: "blue", description: "The assets and security findings recorded during completed infrastructure audits.", bullets: ["Current assets", "Endpoints", "Network", "Security"] },
  { id: "proposed", title: "Proposed", source: "BOQ", icon: FileText, tone: "purple", description: "Products, services, and quantities recommended in the bill of quantities.", bullets: ["Sanitization", "EPS / XDR", "Router and switch", "Firewall and server OS", "Phoenix ODR and other items"] },
  { id: "restructure", title: "Restructure", source: "PROFORMA INVOICE", icon: Boxes, tone: "teal", description: "Quantities included in client proforma invoices. Confirmation does not indicate installation or deployment.", bullets: ["PI-confirmed items", "Confirmed quantities", "Partial quantities", "Pending PI information"] },
];

function makeDashboardModel(data) {
  const severityCounts = data.cves.reduce((counts, cve) => {
    counts[severityFromCvss(cve.cvss)] += 1;
    return counts;
  }, { Critical: 0, High: 0, Medium: 0, Low: 0, Unscored: 0 });
  const itemKey = (item) => `${String(item.category).trim().toLowerCase()}\u0000${String(item.unit || "units").trim().toLowerCase()}`;
  const piByKey = new Map(data.piItems.map((item) => [itemKey(item), item]));
  const boqKeys = new Set(data.boqItems.map(itemKey));
  const comparisonData = data.boqItems.map((boq) => {
    const pi = piByKey.get(itemKey(boq));
    return { category: boq.category, proposed: Number(boq.quantity), confirmed: pi?.quantity ?? null, status: pi?.status ?? "pending", unit: boq.unit, comparable: Boolean(pi && pi.unit === boq.unit) };
  });
  for (const pi of data.piItems) {
    if (pi.status === "not-in-boq" && !boqKeys.has(itemKey(pi))) {
      comparisonData.push({ category: pi.category, proposed: null, confirmed: null, status: "not-in-boq", unit: pi.unit, comparable: false });
    }
  }
  return {
    severityCounts,
    comparisonData,
    confirmedLineItems: data.piItems.filter((item) => item.status === "confirmed").length,
    proposedLineItems: new Set(data.boqItems.map((item) => item.category)).size,
    percentText: (item) => item.confirmed !== null && item.comparable && item.proposed > 0 ? `${Math.round(item.confirmed / item.proposed * 100)}%` : null,
  };
}

function SectionHeading({ number, title, description, source }) {
  return <div className="section-heading"><div className="section-title"><span className="section-number">{number}</span><div><h2>{title}</h2><p>{description}</p></div></div>{source && <span className="source-label">{source}</span>}</div>;
}
function MetricCard({ icon: Icon, label, value, detail, tone, indicator }) {
  return <article className={`metric-card ${tone}`}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={17}/></span></div><strong className="metric-value">{value}</strong><div className="metric-bottom"><span>{detail}</span><i className="metric-indicator">{indicator}</i></div></article>;
}
function StageCard({ stage, quantity, itemLabel, onClick }) {
  const Icon = stage.icon;
  return <article className={`stage-card ${stage.tone}${onClick ? " stage-card-clickable" : ""}`} title={stage.description} onClick={onClick} onKeyDown={onClick ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); } } : undefined} tabIndex={onClick ? 0 : undefined} role={onClick ? "button" : undefined}><div className="stage-card-top"><span className="stage-icon"><Icon size={19}/></span><span className="stage-source">{stage.source}</span><CircleHelp size={16} className="tooltip-icon" aria-label={stage.description}/></div><h3>{stage.title}</h3><div className="stage-total">{quantity}<span>{itemLabel}</span></div><p>{stage.description}</p><ul>{stage.bullets.map((text) => <li key={text}><Check size={13}/>{text}</li>)}</ul></article>;
}
function CustomChartTooltip({ active, payload, label, percentText }) {
  if (!active || !payload?.length) return null;
  const datum = payload[0]?.payload;
  return <div className="chart-tooltip"><strong>{label}</strong>{datum?.status === "not-in-boq" ? <span>Not in BOQ</span> : <><span className="tooltip-proposed">Proposed: {datum?.proposed ?? "Not in BOQ"} {datum?.unit}</span><span className="tooltip-confirmed">PI-confirmed: {datum?.confirmed === null ? (datum?.status === "not-confirmed" ? "Not confirmed" : "Pending PI") : `${datum.confirmed} ${datum.unit}`}</span>{percentText(datum) && <span>Adoption: {percentText(datum)} (quantity comparison)</span>}</>}</div>;
}
function App() {
  const [dashboardData, setDashboardData] = useState(fallbackDashboardData);
  const [activeView, setActiveView] = useState("intelligence");
  const [showExistingInfrastructure, setShowExistingInfrastructure] = useState(false);
  const [showProposedInfrastructure, setShowProposedInfrastructure] = useState(false);
  const [showRestructureInfrastructure, setShowRestructureInfrastructure] = useState(false);
  useEffect(() => {
    let active = true;
    const refreshDashboard = async () => {
      try {
        const response = await fetch("http://localhost:4000/api/dashboard");
        if (!response.ok) throw new Error("Dashboard API unavailable");
        const liveData = await response.json();
        const nextData = liveData.mode === "live" && Number(liveData.organizationsAudited) > 0 ? liveData : fallbackDashboardData;
        if (active) setDashboardData((current) => JSON.stringify(current) === JSON.stringify(nextData) ? current : nextData);
      } catch {
        if (active) setDashboardData((current) => current.mode === "demo" ? current : fallbackDashboardData);
      }
    };
    refreshDashboard();
    const timer = window.setInterval(refreshDashboard, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const model = useMemo(() => makeDashboardModel(dashboardData), [dashboardData]);
  const { severityCounts, comparisonData, confirmedLineItems, proposedLineItems, percentText } = model;
  const confirmedPiItems = dashboardData.piItems.filter((item) => item.status === "confirmed");
  const highestAsset = [...dashboardData.existingAssets].filter((asset) => asset.quantity !== null && asset.quantity !== undefined).sort((a, b) => Number(b.quantity) - Number(a.quantity))[0];
  const largestGap = comparisonData.filter((item) => item.confirmed !== null && item.comparable).sort((a, b) => (b.proposed - b.confirmed) - (a.proposed - a.confirmed))[0];
  const pendingCategories = comparisonData.filter((item) => item.status === "pending" || item.status === "not-confirmed").map((item) => item.category);
  const insights = [
    { icon: ArrowUpRight, title: "Largest existing category", text: highestAsset ? `${highestAsset.category} has the highest recorded quantity (${highestAsset.quantity}).` : "No infrastructure data is available yet." },
    { icon: ArrowDownRight, title: "Largest comparable PI gap", text: largestGap ? `${largestGap.category}: ${largestGap.proposed - largestGap.confirmed} ${largestGap.unit} below the BOQ quantity.` : "No comparable BOQ and PI quantities are available yet." },
    { icon: ShieldAlert, title: "Critical CVE findings", text: `${severityCounts.Critical} distinct CVE records meet the critical CVSS threshold.` },
    { icon: CircleHelp, title: "PI information pending", text: pendingCategories.length ? `${pendingCategories.length} BOQ categories: ${pendingCategories.join(", ")}.` : "No PI categories are pending." },
  ];

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark"><Layers3 size={19}/></span><span className="brand-copy"><strong>PrismSuite</strong><small>INTELLIGENCE</small></span></div><div className="nav-caption">MANAGEMENT</div><nav><button type="button" className={activeView === "intelligence" ? "active" : ""} onClick={() => setActiveView("intelligence")}><LayoutDashboard size={17}/> Intelligence Overview</button><button type="button" className={activeView === "certin" ? "active" : ""} onClick={() => setActiveView("certin")}><Building2 size={17}/> CERT-In Directory</button></nav><div className="sidebar-foot"><span className="sidebar-status-dot"/> Portfolio analytics</div></aside>
    <main className="main">{activeView === "certin" ? <CertInDirectory/> : <div className="dashboard">
      <header className="page-heading"><div><span className="eyebrow">IT INFRASTRUCTURE ANALYTICS</span><h1>PrismSuite Intelligence</h1><p>What the audits found, what ITCraft proposed, and what clients included in their PIs.</p></div><span className="portfolio-chip"><Building2 size={15}/>Aggregated portfolio</span></header>
      {dashboardData.mode === "demo" && <div className="demo-banner"><Sparkles size={16}/><span><strong>DEMO DATA</strong> Illustrative preview only. Figures are not live audit or client data.</span></div>}
      <section className="dashboard-section overview-section"><SectionHeading number="01" title="Portfolio Overview" description="A snapshot of the three stages across the audit portfolio."/><div className="metric-grid">
        <MetricCard icon={Building2} label="Organizations audited" value={dashboardData.organizationsAudited} detail="Audit reports represented" tone="blue" indicator="Portfolio"/>
        <MetricCard icon={Monitor} label="Endpoints scanned" value={dashboardData.existingAssets.find((item) => item.category === "Endpoints")?.quantity ?? "—"} detail="Across parsed audit reports" tone="blue" indicator="Existing"/>
        <MetricCard icon={FileText} label="BOQ line items" value={proposedLineItems} detail="Distinct proposed categories" tone="purple" indicator="Proposed"/>
        <MetricCard icon={Check} label="PI-confirmed line items" value={confirmedLineItems} detail="Confirmed categories, not deployments" tone="teal" indicator="Restructure"/>
      </div></section>
      <section className="dashboard-section"><SectionHeading number="02" title="Infrastructure Intelligence" description="Follow the audit journey from current state to recommendation and PI confirmation."/><div className="stage-grid">{stageInfo.map((stage) => <StageCard key={stage.id} stage={stage} quantity={stage.id === "existing" ? dashboardData.existingAssets.length : stage.id === "proposed" ? proposedLineItems : confirmedLineItems} itemLabel={stage.id === "existing" ? "asset categories" : "line items"} onClick={stage.id === "existing" ? () => setShowExistingInfrastructure((open) => !open) : stage.id === "proposed" ? () => setShowProposedInfrastructure((open) => !open) : stage.id === "restructure" ? () => setShowRestructureInfrastructure((open) => !open) : undefined}/>)}</div></section>
      {showExistingInfrastructure && <section className="dashboard-section"><SectionHeading number="03" title="Existing Infrastructure" description="Current assets from IT Audit Reports. Switch subtype counts include only switches explicitly labeled managed or unmanaged." source="SOURCE: IT AUDIT REPORTS"/><div className="infrastructure-layout"><div className="chart-card infrastructure-chart-card"><div className="card-heading"><div><h3>Asset distribution</h3><p>Recorded quantities by infrastructure category</p></div><span className="chart-key"><i className="key-blue"/> Existing</span></div><div className="chart-area existing-chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={dashboardData.existingAssets} layout="vertical" margin={{ top: 4, right: 22, left: 5, bottom: 4 }} barCategoryGap={10}><CartesianGrid horizontal={false} stroke="#edf0f5"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#78849a", fontSize: 11 }}/><YAxis type="category" dataKey="category" width={145} axisLine={false} tickLine={false} tick={{ fill: "#4e5c77", fontSize: 12 }}/><Tooltip cursor={{ fill: "#f4f6fa" }} formatter={(value) => [`${value}`, "Existing quantity"]}/><Bar dataKey="quantity" name="Existing quantity" fill="#4779cf" radius={[0,5,5,0]} maxBarSize={18}/></BarChart></ResponsiveContainer></div></div><div className="asset-grid">{dashboardData.existingAssets.map((asset) => { const Icon = iconByName[asset.icon] ?? Boxes; return <article className="asset-card" key={asset.category}><span className="asset-icon"><Icon size={17}/></span><div className="asset-copy"><span>{asset.category}</span><strong>{asset.quantity ?? "—"}</strong>{asset.quantity === null && <small>No audit data</small>}</div></article>; })}<article className="asset-card cve-asset"><span className="asset-icon"><AlertTriangle size={17}/></span><div className="asset-copy"><span>Critical CVE IDs</span><strong>{severityCounts.Critical}</strong></div></article></div></div></section>}
      
      {showProposedInfrastructure && <section className="dashboard-section"><SectionHeading number="04" title="Proposed Infrastructure" description="Products and quantities recommended in the uploaded BOQs." source="SOURCE: BOQ"/><div className="infrastructure-layout proposed-layout"><div className="chart-card infrastructure-chart-card proposed-chart-card"><div className="card-heading"><div><h3>Proposed distribution</h3><p>Recommended quantities by component category</p></div><span className="chart-key"><i className="key-purple"/> Proposed</span></div><div className="chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={dashboardData.boqItems} layout="vertical" margin={{ top: 4, right: 22, left: 5, bottom: 4 }} barCategoryGap={10}><CartesianGrid horizontal={false} stroke="#edf0f5"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#78849a", fontSize: 11 }}/><YAxis type="category" dataKey="category" width={155} axisLine={false} tickLine={false} tick={{ fill: "#4e5c77", fontSize: 12 }}/><Tooltip cursor={{ fill: "#f4f0ff" }} formatter={(value, _name, item) => [value + " " + (item.payload.unit || "units"), "Proposed quantity"]}/><Bar dataKey="quantity" name="Proposed quantity" fill="#7654c9" radius={[0,5,5,0]} maxBarSize={18}/></BarChart></ResponsiveContainer></div></div><div className="asset-grid proposed-asset-grid">{dashboardData.boqItems.map((asset) => { const Icon = proposedIconFor(asset.category); return <article className="asset-card proposed-asset-card" key={asset.category + "-" + asset.unit}><span className="asset-icon"><Icon size={17}/></span><div className="asset-copy"><span>{asset.category}</span><strong>{asset.quantity ?? String.fromCharCode(8212)}</strong><small>{asset.unit || "units"} proposed</small></div></article>; })}</div></div></section>}
      
      {showRestructureInfrastructure && <section className="dashboard-section"><SectionHeading number="05" title="Confirmed Infrastructure" description="Component quantities confirmed in the uploaded proforma invoices." source="SOURCE: PI"/><div className="infrastructure-layout proposed-layout"><div className="chart-card infrastructure-chart-card confirmed-chart-card"><div className="card-heading"><div><h3>Confirmed distribution</h3><p>PI-confirmed quantities by component category</p></div><span className="chart-key"><i className="key-teal"/> Confirmed</span></div><div className="chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={confirmedPiItems} layout="vertical" margin={{ top: 4, right: 22, left: 5, bottom: 4 }} barCategoryGap={10}><CartesianGrid horizontal={false} stroke="#edf0f5"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#78849a", fontSize: 11 }}/><YAxis type="category" dataKey="category" width={155} axisLine={false} tickLine={false} tick={{ fill: "#4e5c77", fontSize: 12 }}/><Tooltip cursor={{ fill: "#eaf8f4" }} formatter={(value, _name, item) => [value + " " + (item.payload.unit || "units"), "Confirmed quantity"]}/><Bar dataKey="quantity" name="Confirmed quantity" fill="#078f78" radius={[0,5,5,0]} maxBarSize={18}/></BarChart></ResponsiveContainer></div></div><div className="asset-grid confirmed-asset-grid">{confirmedPiItems.map((asset) => { const Icon = proposedIconFor(asset.category); return <article className="asset-card confirmed-asset-card" key={asset.category + "-" + asset.unit}><span className="asset-icon"><Icon size={17}/></span><div className="asset-copy"><span>{asset.category}</span><strong>{asset.quantity ?? String.fromCharCode(8212)}</strong><small>{asset.unit || "units"} confirmed</small></div></article>; })}</div></div></section>}
      <section className="dashboard-section"><SectionHeading number="06" title="Proposed vs Restructure" description="Compare BOQ quantities with PI-confirmed quantities. PI confirmation does not indicate installation or deployment." source="SOURCE: BOQ AND PI"/><div className="chart-card comparison-chart-card"><div className="card-heading comparison-card-heading"><div><h3>BOQ and PI quantities</h3><p>Adoption is shown only for comparable quantities and units.</p></div><span className="pending-hint"><CircleHelp size={14}/> Missing PI is not counted as zero</span></div><div className="chart-legend"><span><i className="key-purple"/>Proposed (BOQ)</span><span><i className="key-teal"/>PI-confirmed</span></div><div className="comparison-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={comparisonData} layout="vertical" barGap={3} barCategoryGap={10} margin={{ top: 5, right: 18, left: 8, bottom: 4 }}><CartesianGrid horizontal={false} stroke="#edf0f5"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#78849a", fontSize: 11 }}/><YAxis type="category" dataKey="category" width={155} axisLine={false} tickLine={false} tick={{ fill: "#34415e", fontSize: 12 }}/><Tooltip content={<CustomChartTooltip percentText={percentText}/>} cursor={{ fill: "#f7f8fb" }}/><Bar dataKey="proposed" name="Proposed (BOQ)" fill="#7654c9" radius={[0,4,4,0]} maxBarSize={13}/><Bar dataKey="confirmed" name="PI-confirmed" fill="#078f78" radius={[0,4,4,0]} maxBarSize={13}>{comparisonData.map((entry) => <Cell key={`${entry.category}-${entry.unit}`} fill={entry.status === "not-in-boq" ? "transparent" : "#078f78"}/>)}</Bar></BarChart></ResponsiveContainer></div><div className="comparison-status-grid">{comparisonData.map((item) => <div className="comparison-status-row" key={`${item.category}-${item.unit}`}><span>{item.category}</span><span className={`status-pill status-${item.status}`}>{item.status === "confirmed" ? (item.confirmed === 0 ? "Zero confirmed" : `Confirmed · ${item.confirmed}`) : item.status === "pending" ? "Pending PI" : item.status === "not-confirmed" ? "Not confirmed" : "Not in BOQ"}</span><span className="adoption-value">{percentText(item) ? `${percentText(item)} adoption` : "—"}</span></div>)}</div></div></section>
      <section className="dashboard-section"><SectionHeading number="07" title="Critical CVE Analysis" description="Distinct vulnerabilities from the audit reports, grouped by CVSS severity." source="SOURCE: IT AUDIT REPORTS"/><div className="severity-grid">{[ ["Critical", severityCounts.Critical, "critical"], ["High", severityCounts.High, "high"], ["Medium", severityCounts.Medium, "medium"], ["Low", severityCounts.Low, "low"], ["Unscored", severityCounts.Unscored, "unscored"] ].map(([label, value, tone]) => <article className={`severity-card ${tone}`} key={label}><span>{label === "Unscored" ? "CVSS not provided" : `${label} severity`}</span><strong>{value}</strong><small>{label === "Critical" ? "CVSS 9.0–10.0" : label === "High" ? "CVSS 7.0–8.9" : label === "Medium" ? "CVSS 4.0–6.9" : label === "Low" ? "CVSS 0.0–3.9" : "Score absent from report"}</small></article>)}</div><div className="table-card"><div className="table-title"><div><h3>Vulnerability findings</h3><p>{dashboardData.cves.length} distinct CVE records · affected audit reports aggregated</p></div></div><div className="table-scroll"><table><thead><tr><th>CVE ID</th><th>Vulnerability name</th><th>CVSS score</th><th>Severity</th><th>Affected audit reports</th></tr></thead><tbody>{dashboardData.cves.map((cve) => { const severity = severityFromCvss(cve.cvss); return <tr key={cve.id}><td className="cve-id">{cve.id}</td><td>{cve.name}</td><td><strong>{cve.cvss == null ? "Not provided" : Number(cve.cvss).toFixed(1)}</strong></td><td><span className={`severity-tag ${severity.toLowerCase()}`}>{severity}</span></td><td>{cve.affectedReports}</td></tr>; })}</tbody></table></div></div><p className="method-note">Severity derived from CVSS: Critical 9.0–10.0; High 7.0–8.9; Medium 4.0–6.9; Low 0.0–3.9. CVEs without a report score remain unscored.</p></section>
      <section className="dashboard-section insights-section"><SectionHeading number="08" title="Intelligence Insights" description="Portfolio observations calculated from the currently loaded dashboard data."/><div className="insights-grid">{insights.map(({ icon: Icon, title, text }) => <article className="insight-card" key={title}><span className="insight-icon"><Icon size={17}/></span><div><h3>{title}</h3><p>{text}</p></div></article>)}</div></section>
      <footer className="dashboard-footer"><span>PrismSuite Intelligence</span><span>Aggregated portfolio view · No organization names displayed</span></footer>
    </div>}</main>
  </div>;
}
export default App;








