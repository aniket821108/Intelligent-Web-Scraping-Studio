import { getDomainComplianceRule } from '../../services/complianceService';
import { ComplianceBlockError, ValidationError } from '../../utils/errors';
import { CustomWebsiteAdapter } from './CustomWebsiteAdapter';
import { GenericWebsiteAdapter } from './GenericWebsiteAdapter';
import { InspectionOnlyAdapter } from './InspectionOnlyAdapter';
import { MovieCatalogueAdapter } from './MovieCatalogueAdapter';
import { WebsiteAdapter } from './types';

const adapters: WebsiteAdapter[] = [
  new GenericWebsiteAdapter(),
  new MovieCatalogueAdapter(),
  new CustomWebsiteAdapter(),
  new InspectionOnlyAdapter(),
];

export function listAdaptersMeta() {
  return adapters.map((adapter) => ({
    name: adapter.name,
    domain: adapter.domain,
    category: adapter.category,
    executionEnabled: adapter.executionEnabled,
  }));
}

export function resolveAdapter(adapterName?: string, targetUrl?: string): WebsiteAdapter {
  let hostname = '';
  if (targetUrl) {
    try {
      hostname = new URL(targetUrl).hostname.toLowerCase();
    } catch {
      throw new ValidationError(`Invalid target URL "${targetUrl}"`);
    }
  }

  // Domain-specific compliance restrictions cannot be bypassed by selecting GenericWebsiteAdapter
  if (hostname) {
    const restricted = getDomainComplianceRule(hostname);
    if (restricted?.lockedInspectionOnly) {
      if (adapterName && adapterName !== 'InspectionOnlyAdapter') {
        throw new ComplianceBlockError(
          `Domain "${hostname}" is governed by InspectionOnlyAdapter compliance lock; generic or custom adapters cannot override it.`,
        );
      }
      return adapters.find((a) => a.name === 'InspectionOnlyAdapter')!;
    }
  }

  if (adapterName) {
    const found = adapters.find((a) => a.name === adapterName);
    if (!found) {
      throw new ValidationError(`Unknown website adapter "${adapterName}"`);
    }
    return found;
  }

  return adapters.find((a) => a.name === 'GenericWebsiteAdapter')!;
}
