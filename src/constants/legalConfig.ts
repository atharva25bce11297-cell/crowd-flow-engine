/**
 * Centralized domain, brand, and contact configuration for KYC, legal routes,
 * footer links, and compliance dossiers.
 * Swap these values once before launch to update /terms, /privacy, /refunds,
 * and report footers globally.
 */

export const LEGAL_CONFIG = {
  brandName: 'CrowdFlow Engine',
  legalEntityName: 'Atharva Bhargava / CrowdFlow Engine',
  domain: 'crowdflow-engine.com',
  canonicalOrigin: 'https://crowdflow-engine.com',
  supportEmail: 'support@crowdflow-engine.com',
  securityEmail: 'security@crowdflow-engine.com',
} as const;

export const APP_DOMAIN = LEGAL_CONFIG.domain;
export const COMPANY_BRAND_NAME = LEGAL_CONFIG.brandName;
export const LEGAL_ENTITY_NAME = LEGAL_CONFIG.legalEntityName;
export const SUPPORT_EMAIL = LEGAL_CONFIG.supportEmail;
export const SECURITY_EMAIL = LEGAL_CONFIG.securityEmail;
