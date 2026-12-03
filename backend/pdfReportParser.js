
const CATEGORY_MAP = new Map([
  ["laptop", "Endpoints"], ["laptops", "Endpoints"], ["desktop", "Endpoints"], ["desktops", "Endpoints"],
  ["endpoint", "Endpoints"], ["endpoints", "Endpoints"], ["router", "Routers"], ["routers", "Routers"],
  ["switch", "Switches"], ["switches", "Switches"], ["managed switch", "Managed Switches"], ["managed switches", "Managed Switches"],
  ["unmanaged switch", "Unmanaged Switches"], ["unmanaged switches", "Unmanaged Switches"],
  ["antivirus", "Antivirus"], ["eps", "EPS"], ["access point", "Access Points"], ["access points", "Access Points"],
  ["server", "Servers"], ["servers", "Servers"], ["backup device", "Backup Devices"], ["backup devices", "Backup Devices"],
  ["firewall", "Firewalls"], ["firewalls", "Firewalls"], ["phoenix odr", "Phoenix ODR"], ["phoenix dr", "Phoenix ODR"],
]);

function normalizeAssetCategory(value) {
  const clean = String(value || "").trim().replace(/\s+/g, " ");
  return CATEGORY_MAP.get(clean.toLowerCase()) || clean;
}

function parseAssetSummary(text) {
  const heading = /Asset Summary/i.exec(text);
  if (!heading) return null;
  const remaining = text.slice(heading.index);
  const tableAt = remaining.search(/System\s+Type\s+Quantit\s*y/i);
  if (tableAt < 0) return null;
  // Keep extraction inside the summary area. Some multi-page PDFs repeat
  // numbered rows later in the document, so scanning the whole file inflates totals.
  let section = remaining.slice(tableAt, tableAt + 3000);
  const end = /\n\s*(?:Infra Setup|OS Distribution|Operating System Distribution|Data Network Security Components|Installed Software)\b/i.exec(section);
  if (end) section = section.slice(0, end.index);
  const totals = new Map();
  for (const line of section.split(/\r?\n/)) {
    const row = /^\s*\d{1,3}\s+(.+?)\s+(\d+)\s*$/.exec(line);
    if (!row) continue;
    const category = normalizeAssetCategory(row[1]);
    if (!["Endpoints", "Routers", "Switches", "Access Points", "Servers", "Backup Devices", "Firewalls", "Phoenix ODR"].includes(category)) continue;
    totals.set(category, (totals.get(category) || 0) + Number(row[2]));
  }
  if (!totals.size) {
    // Some multi-branch audit PDFs split the table header and show endpoint
    // inventory as Laptop/Desktop subtotals followed by per-branch totals.
    const lines = section.split(/\r?\n/);
    const serverStart = lines.findIndex((line) => /^\s*\d+\s+Servers?\b/i.test(line));
    const endpointLines = lines.slice(0, serverStart < 0 ? lines.length : serverStart);
    let endpointTotal = 0;
    for (const line of endpointLines) {
      const endpoint = /^\s*(?:Laptop|Desktop)s?\s*[-:]\s*(\d+)\s*$/i.exec(line);
      if (endpoint) endpointTotal += Number(endpoint[1]);
    }
    if (endpointTotal > 0) totals.set("Endpoints", endpointTotal);
    const categoryHeader = /^\s*\d+\s+(Servers?|Firewalls?|Backup Devices?|Switches?|Routers?|Access Points?)\b(.*)$/i;
    for (let index = Math.max(serverStart, 0); index < lines.length; index += 1) {
      const header = categoryHeader.exec(lines[index]);
      if (!header) continue;
      const category = normalizeAssetCategory(header[1]);
      const values = [];
      if (/[-–—]\s*$/.test(header[2])) {
        totals.set(category, 0);
        continue;
      }
      const inlineValue = /\b(\d+)\s*$/.exec(header[2]);
      if (inlineValue) values.push(Number(inlineValue[1]));
      for (let cursor = index + 1; cursor < lines.length && !categoryHeader.test(lines[cursor]); cursor += 1) {
        const valuesOnLine = /(?:^|:\s*)(\d+(?:\s+\d+)*)\s*$/.exec(lines[cursor]);
        if (valuesOnLine) values.push(...valuesOnLine[1].trim().split(/\s+/).map(Number));
      }
      if (values.length) totals.set(category, Math.max(...values));
    }
  }
  return totals.size ? [...totals].map(([category, quantity]) => ({ category, quantity })) : null;
}

function parseSwitchTypeCounts(text) {
  const infraHeading = /\bInfra Setup\b/i.exec(text);
  if (!infraHeading) return [];
  let infra = text.slice(infraHeading.index + infraHeading[0].length);
  const sectionEnd = /\n\s*(?:OS Distribution|Data Network Security Components|Endpoint Protection Summary|Gap Analysis\s*\/\s*Recommendations)\b/i.exec(infra);
  if (sectionEnd) infra = infra.slice(0, sectionEnd.index);
  const switchHeading = /(?:^|\n)\s*(?:\d+\s+)?Switch(?:es)?\b/i.exec(infra);
  if (!switchHeading) return [];
  let switchBlock = infra.slice(switchHeading.index);
  const nextCategory = /\n\s*(?:\d+\s+)?(?:Routers?|Access Points?|Servers?|Firewalls?|Backup Devices?|NAS)\b/i.exec(switchBlock);
  if (nextCategory) switchBlock = switchBlock.slice(0, nextCategory.index);
  const unmanaged = (switchBlock.match(/\bUnmanaged\s+Switch(?:es)?\b/gi) || []).length;
  const managed = (switchBlock.match(/\bManaged\s+Switch(?:es)?\b/gi) || []).length;
  const result = [];
  if (managed) result.push({ category: "Managed Switches", quantity: managed });
  if (unmanaged) result.push({ category: "Unmanaged Switches", quantity: unmanaged });
  return result;
}

function securityComponentsSection(text) {
  const heading = /Data Network Security Components/i.exec(text);
  if (!heading) return null;
  let section = text.slice(heading.index + heading[0].length);
  const end = /\n\s*(?:Installed Software|OS & Applications on Systems|Summary Scores|License Summary)\b/i.exec(section);
  if (end) section = section.slice(0, end.index);
  return section;
}

function countValues(segment) {
  const clean = segment
    .replace(/\b360\s+Total\s+Security\b/gi, "Total Security")
    .replace(/\b(?:version|ver\.?|v)\s*\d+(?:\.\d+)*/gi, "")
    .replace(/\([^)]*\)/g, " ");
  const explicitCounts = [...clean.matchAll(/:\s*(\d+)\b/g)].map((match) => Number(match[1]));
  if (explicitCounts.length) return explicitCounts.reduce((sum, value) => sum + value, 0);
  const values = [...clean.matchAll(/\b\d+\b/g)].map((match) => Number(match[0]));
  if (!values.length) return /\b(?:N\/A|NA|none)\b|(?:^|[\s,])-(?:$|[\s,])/i.test(clean) ? 0 : null;
  const totalWithoutRepeatedGrandTotal = values.slice(0, -1).reduce((sum, value) => sum + value, 0);
  if (values.length > 1 && values.at(-1) === totalWithoutRepeatedGrandTotal) return totalWithoutRepeatedGrandTotal;
  return values.reduce((sum, value) => sum + value, 0);
}

function getTechnologyCount(section, technology) {
  const expression = technology === "EPS" ? /\bEPS(?:\s*\/\s*XDR)?\b/gi : /\bAntivirus\b/gi;
  let match;
  while ((match = expression.exec(section))) {
    const before = section.slice(Math.max(0, match.index - 24), match.index);
    if (technology === "EPS" && /Antivirus\s*\/\s*$/i.test(before)) continue;
    let start = match.index + match[0].length;
    let remaining = section.slice(start);
    if (technology === "Antivirus") {
      const combinedLabel = /^\s*\/\s*EPS\s*\([^)]*\)/i.exec(remaining);
      if (combinedLabel) { start += combinedLabel[0].length; remaining = section.slice(start); }
    }
    const stopPattern = technology === "EPS"
      ? /\b(?:Antivirus|EDR\s*\/\s*XDR|XDR|ATP|DLP|MDM|BYOD|IDS\s*\/\s*IPS|Identity Management|Encryption|PAM)\b/i
      : /\b(?:EPS|EDR\s*\/\s*XDR|XDR|ATP|DLP|MDM|BYOD|IDS\s*\/\s*IPS|Identity Management|Encryption|PAM)\b/i;
    const stop = stopPattern.exec(remaining);
    const segment = remaining.slice(0, stop ? stop.index : remaining.length);
    if (technology === "Antivirus" && /\bNo Antivirus\b/i.test(segment) && !/\b(?:Windows Defender|Quick Heal|McAfee|Avast|Sophos|Kaspersky|eScan|Norton|AVG|Avira|Malwarebytes|360 Total Security|Net Protector)\b/i.test(segment)) return 0;
    const value = countValues(segment);
    if (value !== null) return value;
  }
  return null;
}

function parseCurrentAntivirusCount(text) {
  const heading = /Endpoint Protection Summary/i.exec(text);
  if (heading) {
    let summary = text.slice(heading.index, heading.index + 4500);
    const end = /\n\s*(?:Sanitize all systems|2\.\s*Recommendation|Summary Scores|Infra Setup)\b/i.exec(summary.slice(heading[0].length));
    if (end) summary = summary.slice(0, heading[0].length + end.index);
    if (/Current AV\s+Count/i.test(summary)) {
      let total = 0; let sawRow = false;
      for (const line of summary.split(/\r?\n/)) {
        const row = /^\s*\d+\s+(.+?)\s+(\d+)\s+Upgrade\s+to\s+EPS\b/i.exec(line);
        if (!row) continue;
        sawRow = true;
        if (!/No Antivirus/i.test(row[1])) total += Number(row[2]);
      }
      if (sawRow) return total;
    }
  }
  const section = securityComponentsSection(text);
  return section ? getTechnologyCount(section, "Antivirus") : null;
}

function parseCurrentEpsCount(text) {
  const section = securityComponentsSection(text);
  return section ? getTechnologyCount(section, "EPS") : null;
}

function parseCves(text) {
  const ids = [...new Set([...text.matchAll(/\bCVE-\d{4}-\d{3,7}\b/gi)].map((m) => m[0].toUpperCase()))];
  return ids.map((id) => {
    const at = text.toUpperCase().indexOf(id);
    const excerpt = text.slice(at + id.length, Math.min(text.length, at + 1200));
    const score = /CVSS(?:\s*v?\d(?:\.\d)?)?\s*[:=]?\s*(10(?:\.0)?|[0-9](?:\.[0-9])?)/i.exec(excerpt);
    const name = excerpt.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^CVSS/i.test(line)).slice(0, 3).join(" ").slice(0, 255) || "Priority CVE finding";
    return { cve_id: id, name, cvss: score ? Number(score[1]) : null };
  });
}

function parseReportText(text) {
  const assets = parseAssetSummary(text);
  if (!assets) throw new Error("Could not parse supported Asset Summary; report skipped to prevent incorrect zero counts");
  const date = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/.exec(text.slice(0, 5000));
  let auditDate = null;
  if (date) {
    let first = Number(date[1]); let second = Number(date[2]); const year = Number(date[3]);
    if (first > 12 && second <= 12) [first, second] = [second, first];
    if (first >= 1 && first <= 12 && second >= 1 && second <= 31) auditDate = `${year}-${String(first).padStart(2, "0")}-${String(second).padStart(2, "0")}`;
  }
  const detailedSwitches = parseSwitchTypeCounts(text);
  const currentAssets = assets.filter((item) => item.category !== "Switches");
  currentAssets.push(...detailedSwitches);
  const antivirus = parseCurrentAntivirusCount(text);
  const eps = parseCurrentEpsCount(text);
  if (antivirus !== null) currentAssets.push({ category: "Antivirus", quantity: antivirus });
  if (eps !== null) currentAssets.push({ category: "EPS", quantity: eps });
  return { assets: currentAssets, cves: parseCves(text), audit_date: auditDate };
}

module.exports = { normalizeAssetCategory, parseReportText };
