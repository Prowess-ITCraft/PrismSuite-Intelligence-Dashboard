require("dotenv").config();
const fs = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const chokidar = require("chokidar");
const mysql = require("mysql2/promise");
const { PDFParse } = require("pdf-parse");
const { normalizeAssetCategory, parseReportText } = require("./pdfReportParser");

const PORT = Number(process.env.PORT || 4000);
const DATA_WATCH_PATH = path.resolve(process.env.DATA_WATCH_PATH || "C:\\PrismSuite_Data");
const PDF_WATCH_PATH = path.resolve(process.env.PDF_WATCH_PATH || path.join(__dirname, "..", "documents", "Audit_Reports"));
const ALLOWED_PI_STATUSES = new Set(["confirmed", "not-confirmed", "pending", "not-in-boq"]);
const ICONS = {
  endpoints: "monitor", router: "router", routers: "router", switch: "network", switches: "network",
  "managed switches": "network", "unmanaged switches": "network", antivirus: "shield", eps: "shield",
  "access point": "wifi", "access points": "wifi", server: "server", servers: "server",
  "backup device": "database", "backup devices": "database", "phoenix odr": "shield",
  firewall: "shield", firewalls: "shield",
};
const EXISTING_CATEGORIES = ["Endpoints", "Routers", "Managed Switches", "Unmanaged Switches", "Access Points", "Servers", "Backup Devices", "Phoenix ODR", "Firewalls", "Antivirus", "EPS"];
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || "127.0.0.1",
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root",
  password: process.env.MYSQL_PASSWORD || "",
  allowPublicKeyRetrieval: process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === "true",
  database: process.env.MYSQL_DATABASE || "prismsuite_db",
  waitForConnections: true, connectionLimit: 10, queueLimit: 0, decimalNumbers: true,
});
const app = express();
const corsOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((v) => v.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins }));
app.use(express.json({ limit: "1mb" }));

const iconFor = (category) => ICONS[String(category || "").trim().toLowerCase()] || "layers";
const numberOrNull = (value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const keyFor = (category, unit) => `${String(category).trim().toLowerCase()}\u0000${String(unit || "units").trim().toLowerCase()}`;

async function getDashboardData() {
  const [[organizationRows], [assetRows], [boqRows], [piRows], [cveRows]] = await Promise.all([
    pool.query("SELECT COUNT(*) AS total FROM organizations WHERE client_name <> 'REPLACE_WITH_CLIENT_NAME'"),
    pool.query("SELECT category, SUM(quantity) AS quantity FROM existing_assets a JOIN organizations o ON o.id = a.organization_id WHERE o.client_name <> 'REPLACE_WITH_CLIENT_NAME' AND category IN ('Endpoints','Routers','Managed Switches','Unmanaged Switches','Access Points','Servers','Backup Devices','Phoenix ODR','Firewalls','Antivirus','EPS') GROUP BY category ORDER BY category"),
    pool.query("SELECT category, unit, SUM(quantity) AS quantity FROM boq_items b JOIN organizations o ON o.id = b.organization_id WHERE o.client_name <> 'REPLACE_WITH_CLIENT_NAME' GROUP BY category, unit ORDER BY category, unit"),
    pool.query(`SELECT category, unit,
      SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE NULL END) AS quantity,
      SUM(status = 'confirmed') AS confirmed_count,
      SUM(status = 'not-confirmed') AS not_confirmed_count,
      SUM(status = 'not-in-boq') AS not_in_boq_count
      FROM pi_items p JOIN organizations o ON o.id = p.organization_id WHERE o.client_name <> 'REPLACE_WITH_CLIENT_NAME' GROUP BY category, unit ORDER BY category, unit`),
    pool.query(`SELECT cve_id AS id, MAX(name) AS name, MAX(cvss) AS cvss,
      COUNT(DISTINCT organization_id) AS affectedReports
      FROM cve_findings c JOIN organizations o ON o.id = c.organization_id WHERE o.client_name <> 'REPLACE_WITH_CLIENT_NAME' GROUP BY cve_id ORDER BY cvss DESC, id ASC`),
  ]);
  const boqKeys = new Set(boqRows.map((item) => keyFor(item.category, item.unit)));
  const piKeys = new Set();
  const piItems = piRows.map((item) => {
    const key = keyFor(item.category, item.unit);
    piKeys.add(key);
    let status = "pending";
    if (Number(item.confirmed_count) > 0) status = "confirmed";
    else if (Number(item.not_in_boq_count) > 0 || !boqKeys.has(key)) status = "not-in-boq";
    else if (Number(item.not_confirmed_count) > 0) status = "not-confirmed";
    return { category: item.category, quantity: numberOrNull(item.quantity), unit: item.unit, status };
  });
  // A BOQ item with no PI record is pending, never a confirmed zero.
  for (const item of boqRows) {
    const key = keyFor(item.category, item.unit);
    if (!piKeys.has(key)) piItems.push({ category: item.category, quantity: null, unit: item.unit, status: "pending" });
  }
  return {
    mode: "live",
    organizationsAudited: Number(organizationRows[0]?.total || 0),
    existingAssets: EXISTING_CATEGORIES.map((category) => {
      const item = assetRows.find((row) => row.category === category);
      return { category, quantity: item ? numberOrNull(item.quantity) : null, icon: iconFor(category) };
    }),
    boqItems: boqRows.map((item) => ({ category: item.category, quantity: numberOrNull(item.quantity) ?? 0, unit: item.unit })),
    piItems,
    cves: cveRows.map((item) => ({ id: item.id, name: item.name, cvss: numberOrNull(item.cvss), affectedReports: Number(item.affectedReports || 0) })),
  };
}
app.get("/api/certin-directory", async (_req, res) => {
  try {
    const filePath = path.resolve(__dirname, "..", "data", "certin", "directory.json");
    res.json(JSON.parse(await fs.readFile(filePath, "utf8")));
  } catch (error) {
    console.error("CERT-In directory read failed:", error.message);
    res.status(500).json({ error: "CERT-In directory data is temporarily unavailable." });
  }
});
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.get("/api/dashboard", async (_req, res) => {
  try { res.json(await getDashboardData()); }
  catch (error) { console.error("Dashboard query failed:", error.message); res.status(500).json({ error: "Dashboard data is temporarily unavailable." }); }
});

function requiredText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} must be a non-empty string`);
  return value.trim();
}
function nullableQuantity(value, field, required = false) {
  if ((value === null || value === undefined || value === "") && !required) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${field} must be a non-negative integer${required ? "" : " or null"}`);
  return parsed;
}
function validateReport(data) {
  const assets = data.assets ?? data.existing_assets;
  const cves = data.cves ?? data.findings;
  if (!Array.isArray(assets) || !Array.isArray(cves)) throw new Error("Report JSON requires assets and cves arrays");
  return {
    assets: assets.map((item) => ({ category: normalizeAssetCategory(requiredText(item.category, "asset.category")), quantity: nullableQuantity(item.quantity, "asset.quantity") })),
    cves: cves.map((item) => {
      const cvss = item.cvss === null || item.cvss === undefined || item.cvss === "" ? null : Number(item.cvss);
      if (cvss !== null && (!Number.isFinite(cvss) || cvss < 0 || cvss > 10)) throw new Error("cve.cvss must be between 0 and 10 or null");
      return { cve_id: requiredText(item.cve_id ?? item.id, "cve.cve_id"), name: requiredText(item.name, "cve.name"), cvss };
    }),
  };
}
function validateBoq(data) {
  const items = data.items ?? data.boq_items;
  if (!Array.isArray(items)) throw new Error("BOQ JSON requires an items array");
  return items.map((item) => ({
    category: requiredText(item.category, "boq_item.category"),
    quantity: nullableQuantity(item.quantity, "boq_item.quantity", true),
    unit: item.unit ? requiredText(item.unit, "boq_item.unit") : "units",
  }));
}
function validatePi(data) {
  const items = data.items ?? data.pi_items;
  if (!Array.isArray(items)) throw new Error("PI JSON requires an items array");
  return items.map((item) => {
    const status = String(item.status || "pending").trim().toLowerCase();
    if (!ALLOWED_PI_STATUSES.has(status)) throw new Error(`Unsupported PI status: ${status}`);
    return {
      category: requiredText(item.category, "pi_item.category"), quantity: nullableQuantity(item.quantity, "pi_item.quantity"),
      unit: item.unit ? requiredText(item.unit, "pi_item.unit") : "units", status,
    };
  });
}
async function insertRows(connection, sql, rows, valuesForRow) {
  for (const row of rows) await connection.execute(sql, valuesForRow(row));
}

async function importFile(filePath, fileType) {
  const raw = await fs.readFile(filePath, "utf8");
  const data = JSON.parse(raw.replace(/^\uFEFF/, ""));
  const metadata = data.organization || data.client || {};
  const relativeParts = path.relative(DATA_WATCH_PATH, filePath).split(path.sep).filter(Boolean);
  const folderCode = relativeParts.length > 1 ? relativeParts[0] : "";
  const clientCode = requiredText(metadata.client_code || data.client_code || folderCode, "client_code");
  const suppliedName = metadata.client_name || data.client_name;
  const hasExplicitName = typeof suppliedName === "string" && Boolean(suppliedName.trim());
  const clientName = hasExplicitName ? suppliedName.trim() : clientCode;
  const auditDate = metadata.audit_date || data.audit_date || null;
  const phase = metadata.phase || data.phase || ({ report: "Existing", boq: "Proposed", pi: "Restructure" })[fileType];
  const rows = fileType === "report" ? validateReport(data) : fileType === "boq" ? { items: validateBoq(data) } : { items: validatePi(data) };

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [upsert] = await connection.execute(
      `INSERT INTO organizations (client_code, client_name, audit_date, phase) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id),
       client_name = IF(?, VALUES(client_name), client_name),
       audit_date = COALESCE(VALUES(audit_date), audit_date), phase = COALESCE(VALUES(phase), phase)`,
      [clientCode, clientName, auditDate, phase, hasExplicitName],
    );
    const organizationId = upsert.insertId;
    if (!organizationId) throw new Error("Could not resolve the organization record");

    if (fileType === "report") {
      await connection.execute("DELETE FROM existing_assets WHERE organization_id = ?", [organizationId]);
      await connection.execute("DELETE FROM cve_findings WHERE organization_id = ?", [organizationId]);
      await insertRows(connection, "INSERT INTO existing_assets (organization_id, category, quantity) VALUES (?, ?, ?)", rows.assets, (item) => [organizationId, item.category, item.quantity]);
      await insertRows(connection, "INSERT INTO cve_findings (organization_id, cve_id, name, cvss) VALUES (?, ?, ?, ?)", rows.cves, (item) => [organizationId, item.cve_id, item.name, item.cvss]);
    } else if (fileType === "boq") {
      await connection.execute("DELETE FROM boq_items WHERE organization_id = ?", [organizationId]);
      await insertRows(connection, "INSERT INTO boq_items (organization_id, category, quantity, unit) VALUES (?, ?, ?, ?)", rows.items, (item) => [organizationId, item.category, item.quantity, item.unit]);
    } else {
      await connection.execute("DELETE FROM pi_items WHERE organization_id = ?", [organizationId]);
      await insertRows(connection, "INSERT INTO pi_items (organization_id, category, quantity, unit, status) VALUES (?, ?, ?, ?, ?)", rows.items, (item) => [organizationId, item.category, item.quantity, item.unit, item.status]);
    }
    await connection.commit();
    console.info(`Imported ${fileType} JSON (${path.basename(filePath)})`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}
function safeClientCode(value) {
  const code = String(value).replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 90);
  return code || `report_${Date.now()}`;
}
async function importPdfReport(filePath) {
  const parser = new PDFParse({ data: await fs.readFile(filePath) });
  let text;
  try { text = (await parser.getText()).text; } finally { await parser.destroy(); }
  const data = parseReportText(text);
  const watchedRoot = path.resolve(filePath).startsWith(`${DATA_WATCH_PATH}${path.sep}`) ? DATA_WATCH_PATH : PDF_WATCH_PATH;
  const relative = path.relative(watchedRoot, filePath);
  const parts = relative.split(path.sep).filter(Boolean);
  const parentCode = parts.length > 1 ? parts[0] : "";
  const clientCode = safeClientCode(parentCode || path.basename(filePath, path.extname(filePath)));
  const clientName = path.basename(filePath, path.extname(filePath)).slice(0, 200);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [upsert] = await connection.execute(
      `INSERT INTO organizations (client_code, client_name, audit_date, phase) VALUES (?, ?, ?, 'Existing')
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), client_name = VALUES(client_name), audit_date = COALESCE(VALUES(audit_date), audit_date)`,
      [clientCode, clientName, data.audit_date],
    );
    const organizationId = upsert.insertId;
    await connection.execute("DELETE FROM existing_assets WHERE organization_id = ?", [organizationId]);
    await connection.execute("DELETE FROM cve_findings WHERE organization_id = ?", [organizationId]);
    await insertRows(connection, "INSERT INTO existing_assets (organization_id, category, quantity) VALUES (?, ?, ?)", data.assets, (item) => [organizationId, item.category, item.quantity]);
    await insertRows(connection, "INSERT INTO cve_findings (organization_id, cve_id, name, cvss) VALUES (?, ?, ?, ?)", data.cves, (item) => [organizationId, item.cve_id, item.name, item.cvss]);
    await connection.commit();
    console.info(`Imported audit PDF (${path.basename(filePath)}): ${data.assets.length} asset categories, ${data.cves.length} distinct CVEs`);
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
function fileTypeFor(filePath) {
  if (path.extname(filePath).toLowerCase() !== ".json") return null;
  const name = path.basename(filePath).toLowerCase();
  if (name.includes("report")) return "report";
  if (name.includes("boq")) return "boq";
  if (name.includes("pi")) return "pi";
  return null;
}
const fileQueues = new Map();
let importTail = Promise.resolve();
function queueImport(filePath, type) {
  const current = importTail.catch(() => undefined)
    .then(() => importFile(filePath, type))
    .catch((error) => console.error(`Could not import ${path.basename(filePath)}:`, error.message));
  importTail = current;
  fileQueues.set(filePath, current);
  current.finally(() => { if (fileQueues.get(filePath) === current) fileQueues.delete(filePath); });
}

async function start() {
  await pool.query("SELECT 1");
  await fs.mkdir(DATA_WATCH_PATH, { recursive: true });
  await fs.mkdir(PDF_WATCH_PATH, { recursive: true });
  app.listen(PORT, () => console.info(`PrismSuite API listening on http://localhost:${PORT}`));
  const watcher = chokidar.watch([DATA_WATCH_PATH, PDF_WATCH_PATH], {
    ignoreInitial: false,
    awaitWriteFinish: { stabilityThreshold: 1200, pollInterval: 100 },
    ignored: (filePath, stats) => Boolean(stats?.isFile() && ![".json", ".pdf"].includes(path.extname(filePath).toLowerCase())),
  });
  const handleFile = (filePath) => {
    if (path.extname(filePath).toLowerCase() === ".pdf" && [DATA_WATCH_PATH, PDF_WATCH_PATH].some((root) => path.resolve(filePath).startsWith(`${root}${path.sep}`))) {
      const current = importTail.catch(() => undefined).then(() => importPdfReport(filePath)).catch((error) => console.error(`Could not import audit PDF (${path.basename(filePath)}):`, error.message));
      importTail = current;
      fileQueues.set(filePath, current); current.finally(() => { if (fileQueues.get(filePath) === current) fileQueues.delete(filePath); });
      return;
    }
    const type = fileTypeFor(filePath); if (type) queueImport(filePath, type);
  };
  watcher.on("add", handleFile);
  watcher.on("change", handleFile);
  watcher.on("error", (error) => console.error("Folder watcher error:", error.message));
  watcher.on("ready", () => console.info(`Watching JSON under ${DATA_WATCH_PATH} and audit PDFs under ${PDF_WATCH_PATH}`));
}
start().catch(async (error) => {
  console.error("Backend startup failed:", error.message);
  await pool.end();
  process.exit(1);
});




