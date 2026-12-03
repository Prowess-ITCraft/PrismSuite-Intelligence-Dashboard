CREATE DATABASE IF NOT EXISTS prismsuite_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE prismsuite_db;

CREATE TABLE IF NOT EXISTS organizations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  client_code VARCHAR(100) NOT NULL,
  client_name VARCHAR(200) NOT NULL,
  audit_date DATE NULL,
  phase VARCHAR(50) NULL,
  PRIMARY KEY (id), UNIQUE KEY uq_organizations_client_code (client_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS existing_assets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  category VARCHAR(100) NOT NULL,
  quantity INT NULL,
  PRIMARY KEY (id), KEY ix_existing_assets_org_category (organization_id, category),
  CONSTRAINT fk_existing_assets_organization FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS boq_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  category VARCHAR(100) NOT NULL,
  quantity INT NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'units',
  PRIMARY KEY (id), KEY ix_boq_items_org_category_unit (organization_id, category, unit),
  CONSTRAINT fk_boq_items_organization FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pi_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  category VARCHAR(100) NOT NULL,
  quantity INT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'units',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  PRIMARY KEY (id), KEY ix_pi_items_org_category_unit (organization_id, category, unit),
  CONSTRAINT fk_pi_items_organization FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cve_findings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  cve_id VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  cvss DECIMAL(3,1) NULL,
  PRIMARY KEY (id), KEY ix_cve_findings_org_cve (organization_id, cve_id),
  CONSTRAINT fk_cve_findings_organization FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Also applies to databases created before CVSS became optional.
ALTER TABLE cve_findings MODIFY COLUMN cvss DECIMAL(3,1) NULL;
