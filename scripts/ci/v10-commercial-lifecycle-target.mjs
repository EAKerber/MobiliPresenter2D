// Lightweight selector used by the preview plugin before loading any proof code.
// Pin a real review number before use. A null target never permits writes.
export const TARGET = Object.freeze({ branch: "codex/v10-commercial-hosted-lifecycle-20270101", reviewId: "1727",
  siteId: "20c0dc08-2490-4418-8eec-b298c90cfcce" });

export function isCandidate(env, target = TARGET) {
  if (!/^[1-9][0-9]*$/.test(String(target.reviewId || ""))) return false;
  return (env?.HEAD || env?.BRANCH) === target.branch
    || (target.reviewId !== null && String(env?.REVIEW_ID || "") === target.reviewId);
}
