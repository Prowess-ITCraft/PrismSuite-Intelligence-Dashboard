// Illustrative preview data only. Replace this module with API data when available.
export const dashboardData = {
  mode: "demo",
  organizationsAudited: 4,
  existingAssets: [
    { category: "Endpoints", quantity: 80, icon: "monitor" },
    { category: "Routers", quantity: 14, icon: "router" },
    { category: "Managed Switches", quantity: null, icon: "network" },
    { category: "Unmanaged Switches", quantity: null, icon: "network" },
    { category: "Access Points", quantity: null, icon: "wifi" },
    { category: "Servers", quantity: 4, icon: "server" },
    { category: "Backup Devices", quantity: 2, icon: "database" },
    { category: "Firewalls", quantity: 4, icon: "shield" },
    { category: "Antivirus", quantity: null, icon: "shield" },
    { category: "EPS", quantity: null, icon: "shield" },
    { category: "Phoenix ODR", quantity: 0, icon: "shield" },
  ],
  boqItems: [
    { category: "Sanitization", quantity: 24, unit: "licenses" },
    { category: "EPS / XDR", quantity: 24, unit: "licenses" },
    { category: "Firewall", quantity: 1, unit: "device" },
    { category: "Server OS", quantity: 1, unit: "license" },
    { category: "NAS / Backup", quantity: 1, unit: "device" },
    { category: "Phoenix ODR", quantity: 1, unit: "service" },
    { category: "Other recommended items", quantity: 1, unit: "line item" },
  ],
  // null means no comparable PI quantity is available; zero is an explicit confirmed quantity.
  piItems: [
    { category: "Sanitization", quantity: 24, status: "confirmed", unit: "licenses" },
    { category: "EPS / XDR", quantity: 12, status: "confirmed", unit: "licenses" },
    { category: "Router", quantity: null, status: "not-in-boq", unit: "device" },
    { category: "Switch", quantity: null, status: "not-in-boq", unit: "device" },
    { category: "Firewall", quantity: 1, status: "confirmed", unit: "device" },
    { category: "Server OS", quantity: null, status: "not-confirmed", unit: "license" },
    { category: "NAS / Backup", quantity: 0, status: "confirmed", unit: "device" },
    { category: "Phoenix ODR", quantity: null, status: "pending", unit: "service" },
    { category: "Other recommended items", quantity: null, status: "pending", unit: "line item" },
  ],
  cves: [
    { id: "CVE-2025-10230", name: "Samba WINS hook command injection", cvss: 10.0, affectedReports: 1 },
    { id: "CVE-2017-17663", name: "mini_httpd buffer overflow", cvss: 9.8, affectedReports: 1 },
    { id: "CVE-2017-7494", name: "Samba remote code execution", cvss: 9.8, affectedReports: 1 },
    { id: "CVE-2017-14746", name: "Samba use-after-free", cvss: 9.8, affectedReports: 1 },
    { id: "CVE-2022-45141", name: "Samba Kerberos RC4-HMAC weakness", cvss: 9.8, affectedReports: 1 },
    { id: "CVE-2023-3961", name: "Samba path traversal", cvss: 9.1, affectedReports: 1 },
  ],
};

export function severityFromCvss(score) {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return "Unscored";
  if (score >= 9) return "Critical";
  if (score >= 7) return "High";
  if (score >= 4) return "Medium";
  return "Low";
}






