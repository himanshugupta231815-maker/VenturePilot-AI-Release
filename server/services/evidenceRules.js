export const VERIFIED_EVIDENCE_STATUSES = new Set(["claim_supported", "human_reviewed"]);
export const EXTRACTED_UNVERIFIED_STATUSES = new Set([
  "retrieved",
  "source_reachable",
  "content_extracted",
]);

export function isVerifiedEvidence(item) {
  if (!item) return false;
  const challenged = Boolean(Number(item.challenged_by_human ?? item.challenged ?? 0));
  if (challenged) return false;
  const status = String(item.verification_status ?? item.status ?? "");
  return VERIFIED_EVIDENCE_STATUSES.has(status);
}

export function isExtractedUnverifiedEvidence(item) {
  if (!item) return false;
  const challenged = Boolean(Number(item.challenged_by_human ?? item.challenged ?? 0));
  if (challenged) return false;
  const status = String(item.verification_status ?? item.status ?? "");
  return EXTRACTED_UNVERIFIED_STATUSES.has(status);
}

export function classifyEvidenceItem(item) {
  if (isVerifiedEvidence(item)) return "verified";
  if (isExtractedUnverifiedEvidence(item)) return "extracted_unverified";
  return "unverified_or_challenged";
}
