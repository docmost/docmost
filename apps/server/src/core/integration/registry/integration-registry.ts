import { Injectable } from '@nestjs/common';
import {
  IntegrationDefinition,
  IntegrationProvider,
} from './integration-provider.interface';

// Docmost Cloud only offers the providers it has OAuth apps for.
const CLOUD_INTEGRATION_TYPES = new Set([
  'github',
  'gitlab',
  'linear',
  'microsoft_365',
]);

@Injectable()
export class IntegrationRegistry {
  private providers = new Map<string, IntegrationProvider>();
  readonly disabledTypes: readonly string[];

  constructor(private readonly cloud = false) {
    // Hidden providers keep existing installs. Disabled providers cannot run at all.
    this.disabledTypes = cloud ? ['box', 'dropbox'] : [];
  }

  register(provider: IntegrationProvider): void {
    const { type } = provider.definition;
    if (this.disabledTypes.includes(type)) return;
    if (this.providers.has(type)) {
      throw new Error(`Integration provider "${type}" is already registered`);
    }
    if (this.cloud && !CLOUD_INTEGRATION_TYPES.has(type)) {
      provider.definition.hidden = true;
    }
    this.providers.set(type, provider);
  }

  getProvider(type: string): IntegrationProvider | undefined {
    return this.providers.get(type);
  }

  getAllProviders(): IntegrationProvider[] {
    return Array.from(this.providers.values());
  }

  getAvailableIntegrations(): IntegrationDefinition[] {
    return this.getAllProviders()
      .map((p) => p.definition)
      .filter((definition) => !definition.hidden);
  }

  findUnfurlProvider(
    url: string,
  ): {
    provider: IntegrationProvider;
    match: RegExpMatchArray;
    patternType: string;
  } | null {
    for (const provider of this.providers.values()) {
      if (!provider.definition.unfurlPatterns) continue;
      for (const pattern of provider.definition.unfurlPatterns) {
        const match = url.match(pattern.regex);
        if (match) {
          return { provider, match, patternType: pattern.type };
        }
      }
    }
    return null;
  }
}
