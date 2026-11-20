import { Skb2 } from "~/engine-worker/constant/Skb2";
import { rewriteParityIdentitiesFn } from "~parity/fn/rewriteParityIdentitiesFn";
import type { ParityIntent } from "~parity/type/ParityIntent";

const failureFieldNames = new Map<number, string>(
	Object.entries(Skb2.FailureField).map(([name, field]) => [
		field,
		name,
	]),
);
// Identities a scenario invents to probe refusals live above every issued value.
const probeBase = 2 ** 52;

/** Rewrites `[code, [field, value], …]` failures (outcome errors and failed view reads) as named fields so identities pair by key. */
const readFailureFn = (key: string, value: unknown): unknown => {
	if ((key !== "error" && key !== "failed") || !Array.isArray(value)) return value;
	const [code, ...references] = value;
	const fields: Record<string, unknown> = {};
	for (const reference of references) {
		if (!Array.isArray(reference)) return value;
		const [field, entry] = reference;
		fields[failureFieldNames.get(field) ?? `field${field}`] = entry;
	}
	return {
		code,
		fields,
	};
};

/**
 * One engine's identity bijection, built by first appearance. `toCanonicalFn`
 * rewrites a raw value into canonical identities and drops protocol counters;
 * `toRawFn` rewrites an intent's canonical identities into this engine's numbers.
 * Canonical identities the engine never issued become probes, which fold back
 * only when the engine echoes exactly them.
 */
export const createParityIdentityFn = () => {
	const canonicalByRaw = new Map<number, number>(),
		rawByCanonical = new Map<number, number>(),
		probes = new Set<number>();
	let next = 1;
	const canonicalFn = (raw: unknown): unknown => {
		if (typeof raw !== "number" || raw === 0) return raw;
		const known = canonicalByRaw.get(raw);
		if (known !== undefined) return known;
		if (probes.has(raw)) return raw - probeBase;
		const canonical = next++;
		canonicalByRaw.set(raw, canonical);
		rawByCanonical.set(canonical, raw);
		return canonical;
	};
	const rawFn = (canonical: unknown): unknown => {
		if (typeof canonical !== "number" || canonical === 0) return canonical;
		const known = rawByCanonical.get(canonical);
		if (known !== undefined) return known;
		probes.add(probeBase + canonical);
		return probeBase + canonical;
	};
	return {
		toCanonicalFn: (value: unknown) =>
			rewriteParityIdentitiesFn(value, canonicalFn, true, readFailureFn),
		toRawFn: (intent: ParityIntent): ParityIntent =>
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Identity rewriting keeps the intent's exact shape and replaces only numbers under identity keys.
			rewriteParityIdentitiesFn(intent, rawFn, false) as ParityIntent,
	};
};
