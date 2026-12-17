import type { Prisma } from "../../../generated/prisma/client";
import type { Publication } from "../collectors/types";
import { savePublication } from "../repositories/publications";
import { exclusions, exclusion } from "./exclusions";
import { relevance } from "./game";
import { canonicalUrl, copyHash } from "./normalize";

type Tx = Prisma.TransactionClient;

export async function setExclusion(tx: Tx, input: unknown) {
  const data = exclusion(input);
  const { platform, type, normalizedAccountOrDomain } = data;
  return tx.excludedAccount.upsert({
    where: {
      platform_type_normalizedAccountOrDomain: { platform, type, normalizedAccountOrDomain },
    },
    create: data,
    update: data,
  });
}

export async function filterAndSave(tx: Tx, publications: readonly Publication[]) {
  const rules = exclusions(await tx.excludedAccount.findMany({ where: { enabled: true } }));
  const counters = {
    created: 0,
    updated: 0,
    unchanged: 0,
    duplicateUrl: 0,
    duplicateContent: 0,
    official: 0,
    mirror: 0,
    repost: 0,
    namesake: 0,
    irrelevant: 0,
    officialComments: 0,
    newComments: 0,
    updatedComments: 0,
    repeatedComments: 0,
  };
  const decisions = [];
  const entries = publications.map((input) => {
    const p = { ...input, canonicalUrl: canonicalUrl(input.canonicalUrl) };
    return { p, rule: rules.official(p), fingerprint: copyHash(p.content) };
  });
  // Collect official fingerprints first, even when a mirror arrived earlier.
  for (const { p, rule, fingerprint } of entries) {
    if (!rule || !fingerprint) continue;
    const key = { ruleId: rule.id, origin: p.origin, hash: fingerprint };
    await tx.officialFingerprint.upsert({
      where: { origin_hash_ruleId: key },
      create: key,
      update: {},
    });
  }
  for (const { p, rule, fingerprint } of entries) {
    const { sourceType, externalId, origin } = p;
    const key = { sourceType, externalId, origin };
    const copy =
      !rule &&
      fingerprint &&
      (await tx.officialFingerprint.findFirst({
        where: { origin, hash: fingerprint, rule: { enabled: true } },
      }));
    const reason = rule
      ? "official"
      : rules.repost(p)
        ? "repost"
        : copy
          ? p.metadata.reference || sourceType === "twitter"
            ? "repost"
            : "mirror"
          : relevance(p);
    if (reason) {
      counters[reason]++;
      decisions.push({ ...key, status: reason });
      continue;
    }
    const comments = p.comments.filter((c) => !rules.author(sourceType, c.author));
    counters.officialComments += p.comments.length - comments.length;
    const result = await savePublication(tx, { ...p, comments });
    counters[result.status]++;
    for (const change of result.changes) {
      if (change.status === "created") counters.newComments++;
      else if (change.status === "updated") counters.updatedComments++;
      else counters.repeatedComments++;
    }
    decisions.push({ ...key, ...result });
  }
  return { counters, decisions };
}
