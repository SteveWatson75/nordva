import { z } from 'zod';
import { retailDatasetSchema } from './schema.js';
export function validateRetailDataset(input: unknown) {
  const result = retailDatasetSchema.safeParse(input);
  if (result.success) return { success: true as const, data: result.data };
  return {
    success: false as const,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      reason:
        issue.code === 'custom' && typeof issue.params?.reason === 'string'
          ? issue.params.reason
          : issue.code,
      message: issue.message,
    })),
  };
}
// Invalid examples are inert data, never merged into a canonical dataset.
export const quarantinedFixtureSchema = z.strictObject({
  id: z.string().min(1),
  recordType: z.enum(['product', 'inventory', 'price']),
  description: z.string().min(1),
  record: z.unknown(),
  expectedIssuePaths: z.array(z.string()).min(1),
});
