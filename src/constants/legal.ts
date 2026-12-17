/**
 * Shared legal, attribution, billing processor, and engineering disclaimer constants.
 * Used across the Landing Page footer, Validation Lab, Legal Pages, and Dossier exports.
 */

import {
  APP_DOMAIN,
  COMPANY_BRAND_NAME,
  LEGAL_CONFIG,
  LEGAL_ENTITY_NAME,
  SECURITY_EMAIL,
  SUPPORT_EMAIL,
} from './legalConfig';

export {
  APP_DOMAIN,
  COMPANY_BRAND_NAME,
  LEGAL_CONFIG,
  LEGAL_ENTITY_NAME,
  SECURITY_EMAIL,
  SUPPORT_EMAIL,
};

export const FZ_JUELICH_ATTRIBUTION = {
  archiveName: 'Pedestrian Dynamics Data Archive',
  archiveUrl: 'https://ped.fz-juelich.de/da/',
  archiveDoi: 'DOI: 10.34735/ped.da',
  institution:
    'Institute for Advanced Simulation — Civil Safety Research (IAS-7), Forschungszentrum Jülich GmbH',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  citation:
    'Boltes, M., Holl, S., & Seyfried, A. (2020). Data archive for exploring pedestrian dynamics and its application in dimensioning of facilities for multidirectional streams. Collective Dynamics, 5, A28. DOI: 10.17815/CD.2020.28 (http://hdl.handle.net/2128/24641).',
  shortText:
    'Empirical benchmarks calibrated with Pedestrian Dynamics Data Archive (ped.fz-juelich.de/da/, DOI: 10.34735/ped.da), IAS-7, Forschungszentrum Jülich GmbH (CC BY 4.0).',
} as const;

export const ENGINEERING_DISCLAIMER =
  'CrowdFlow Engine is a pre-design decision-support and spatial analysis tool. Outputs are statistical approximations and do not constitute certified life-safety approval, legal compliance sign-off, or a substitute for review by a licensed Fire Protection Engineer (FPE) or Authority Having Jurisdiction (AHJ).';

export const COMPLIANCE_LEGAL_NOTICE =
  'Generated as a quantitative engineering planning & decision-support aid. Does not constitute statutory government, Police, Fire Department, or UK SIA certification. Site leads must verify physical clearances on site.';

export const PCI_DSS_NOTICE =
  'Payments processed securely via Dodo Payments / Razorpay — CrowdFlow never stores card or bank details.';

export const VALIDATION_BENCHMARK_LABEL = 'Self-Verified Engineering Benchmarks';
