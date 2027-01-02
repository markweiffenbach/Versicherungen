// Zwei Datenstände zusammenführen (z. B. die beiden iPhones); die Regeln stehen in src/shared/merge.ts.
import { MergeStats, mergeCollections } from '../shared/merge';
import { COLLECTIONS, InsuranceData, emptyData } from './model';

export type { MergeStats };

export function mergeData(local: InsuranceData, incoming: InsuranceData): { data: InsuranceData; stats: MergeStats } {
  const data = emptyData();
  const stats = mergeCollections(COLLECTIONS, local, incoming, data);
  return { data, stats };
}
