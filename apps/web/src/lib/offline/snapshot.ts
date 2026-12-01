import { snapshotSchema, type Snapshot } from '@octo/shared';
import type { OctoDatabase } from './db';
import { getExportData } from './repository';

export async function buildSnapshot(db: OctoDatabase): Promise<Snapshot> {
  return snapshotSchema.parse({
    version: 1,
    exportedAt: new Date().toISOString(),
    ...(await getExportData(db)),
  });
}

export function snapshotToJson(snapshot: Snapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function snapshotFromJson(input: string): Snapshot {
  return snapshotSchema.parse(JSON.parse(input));
}
