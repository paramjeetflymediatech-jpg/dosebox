import { PartnerApplication } from '../models';

let partnerTableSynced = false;

/**
 * Ensures the `partner_applications` table exists before handling public or admin requests.
 */
export async function ensurePartnerTable(): Promise<void> {
  if (partnerTableSynced) return;
  try {
    await PartnerApplication.sync();
  } finally {
    partnerTableSynced = true;
  }
}
