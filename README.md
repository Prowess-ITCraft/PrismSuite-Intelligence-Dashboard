# PrismSuite Intelligence: local data setup

This setup imports the audit report PDFs already stored in `documents/Audit_Reports` and watches that folder for additions or updates. It also watches `C:\PrismSuite_Data` recursively for JSON audit, BOQ, and PI files (and audit PDFs), imports them into MySQL, and serves aggregated data to the React dashboard. The dashboard API does not return client or organization names; names remain internal to the database for matching source documents.

Files in `sample_data/` are illustrative and valid as-is. Their client name is a placeholder used only inside MySQL; it is never returned by the API or shown on the dashboard. The dashboard falls back to its demo preview when the API is unavailable or has no organizations.

## Requirements

- MySQL Server and the `mysql` command-line client
- Node.js 24 or newer and npm (required by the current PDF parser)
- PowerShell

## 1. Create the database schema

From the project root:

```powershell
mysql --user=root --password -e "source database/schema.sql"
```

Enter the MySQL root password when prompted. This creates and selects `prismsuite_db`.

## 2. Configure and start the backend

```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Set `MYSQL_USER`, `MYSQL_PASSWORD`, and any host or port values for your MySQL installation. `DATA_WATCH_PATH` defaults to `C:\PrismSuite_Data`. `PDF_WATCH_PATH` defaults to the project's `documents\Audit_Reports` folder when started from `backend`. Keep credentials in `backend/.env`; it is ignored by Git. For local MySQL only, if startup reports that `caching_sha2_password` needs the server RSA key, set `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL=true`. Keep it `false` for remote connections unless you use TLS or otherwise trust the network.

```powershell
cd backend
npm install
npm start
```

The API listens on `http://localhost:4000`. On startup the watcher imports existing JSON files and PDFs, then watches recursively for new or changed files. PDF audit reports are parsed from their `Asset Summary` table and CVE IDs; a PDF without a supported summary is skipped and logged for review rather than imported as zeroes. Files in the JSON folder must include `report`, `boq`, or `pi` in the filename (case-insensitive).

The dashboard will use real data after the backend is connected to MySQL and the importer has finished. PDFs in `documents\Audit_Reports` are imported automatically on backend startup, so restart the backend once the schema is ready. To import files from another C-drive folder, set `PDF_WATCH_PATH` in `backend\.env` or place them under `C:\PrismSuite_Data`.

## 3. Drop in the sample files

In another PowerShell window, from the project root:

```powershell
New-Item -ItemType Directory -Force C:\PrismSuite_Data\Client_01\01_Audit_Report
New-Item -ItemType Directory -Force C:\PrismSuite_Data\Client_01\02_BOQ
New-Item -ItemType Directory -Force C:\PrismSuite_Data\Client_01\03_PI
Copy-Item sample_data\report_data.json C:\PrismSuite_Data\Client_01\01_Audit_Report\report_data.json
Copy-Item sample_data\boq_data.json C:\PrismSuite_Data\Client_01\02_BOQ\boq_data.json
Copy-Item sample_data\pi_data.json C:\PrismSuite_Data\Client_01\03_PI\pi_data.json
```

The copied files can be imported as-is. If you choose to store a real client label in MySQL, replace `REPLACE_WITH_CLIENT_NAME`; client names are never returned by the API or shown in the dashboard. `client_code` may remain `Client_01` for the sample. If JSON metadata omits `client_code`, the first folder below the watch root is used.

The report JSON requires `assets` and `cves` arrays. BOQ and PI JSON require an `items` array. Quantities must be non-negative integers; use `null` for an unknown quantity. PI status must be `confirmed`, `pending`, `not-confirmed`, or `not-in-boq`. A confirmed zero remains distinct from a missing quantity.

## 4. Start the React dashboard

In another PowerShell window:

```powershell
cd frontend
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The dashboard polls the API every five seconds and uses the existing demo data when the API is offline or has zero organizations.

## API

- `GET http://localhost:4000/api/health` reports backend health.
- `GET http://localhost:4000/api/dashboard` returns aggregated `mode`, organization count, existing assets, BOQ items, PI items, and distinct CVEs. It never includes organization names.

Existing assets aggregate by category. BOQ and PI quantities aggregate by category and unit so unlike units are kept separate. PI quantities sum confirmed rows only; a BOQ item without a PI row is `pending`, never zero. CVEs are distinct by CVE ID and include the number of affected organizations.

## Update behavior

Updating a report PDF replaces that report's existing-asset and CVE rows. Updating a report JSON replaces that client's existing-asset and CVE rows. Updating a BOQ replaces that client's BOQ rows. Updating a PI replaces that client's PI rows. Each import is transactional. CVSS remains unscored when the report does not provide a score. Deleting a source file does not delete its database rows.


