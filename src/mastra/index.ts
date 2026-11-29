import { Mastra } from '@mastra/core/mastra';
import { PostgresStore } from '@mastra/pg';
import {
  Observability,
  MastraStorageExporter,
  SensitiveDataFilter,
} from '@mastra/observability';
import { foundationAgent } from './agents/foundation.js';
import { foundationWorkflow } from './workflows/foundation.js';
import { assertOfflineEnvironment } from '../security/policy.js';
export function createApplication(databaseUrl?: string) {
  assertOfflineEnvironment(process.env);
  return new Mastra({
    agents: { foundationAgent },
    workflows: { foundationWorkflow },
    ...(databaseUrl
      ? {
          storage: new PostgresStore({
            id: 'retail-store',
            connectionString: databaseUrl,
            schemaName: 'mastra',
            max: 3,
          }),
          observability: new Observability({
            configs: {
              local: {
                serviceName: 'nordva',
                exporters: [new MastraStorageExporter()],
                spanOutputProcessors: [new SensitiveDataFilter()],
              },
            },
          }),
        }
      : {}),
  });
}
