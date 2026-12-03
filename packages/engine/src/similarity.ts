/**
 * Compute Jaro similarity between two strings in [0, 1].
 */
export function jaroSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;

  const matchDistance = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  return (
    (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3
  );
}

/**
 * Compute Jaro-Winkler similarity between two strings in [0, 1].
 */
export function jaroWinkler(a: string, b: string, prefixScale = 0.1): number {
  const jaro = jaroSimilarity(a, b);
  if (jaro === 1) return 1;

  let prefix = 0;
  const maxPrefix = Math.min(4, a.length, b.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + prefix * prefixScale * (1 - jaro);
}

/**
 * Token-set Jaccard + Dice similarity for reordered multi-word names.
 * Example: "Acme Cloud Services" vs "Cloud Services Acme" -> 1.0
 */
export function tokenSetSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  // Dice coefficient over token sets
  return (2 * intersection) / (tokensA.size + tokensB.size);
}

/**
 * Combined deterministic similarity for normalized entity strings.
 * Uses the stronger of Jaro-Winkler (good for typos/CJK) and Token-Set Dice (good for word order),
 * with a containment boost when one string is a clear substring of the other (length >= 4).
 */
export function entitySimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const jw = jaroWinkler(a, b);
  const ts = tokenSetSimilarity(a, b);
  let score = Math.max(jw, ts);

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 4 && longer.includes(shorter)) {
    const ratio = shorter.length / longer.length;
    const containmentScore = 0.78 + 0.2 * ratio;
    if (containmentScore > score) {
      score = containmentScore;
    }
  }

  return Math.min(1, Math.max(0, score));
}
