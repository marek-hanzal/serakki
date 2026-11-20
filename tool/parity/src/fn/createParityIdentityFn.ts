import { Skb2 } from "~/engine-worker/constant/Skb2";
import type { ParityIntent } from "~parity/type/ParityIntent";

// Values under these keys are runtime identities: Items, revisions, holds, Jobs and
// Space instances. Their concrete numbers are engine internals; only the pairing is
// gameplay, so they are compared through a bijection built by first appearance.
const identityKeys = new Set([
	"id",
	"itemId",
	"jobId",
	"ownerItemId",
	"ownerId",
	"sourceItemId",
	"targetItemId",
	"originItemId",
	"detailOwnerItemId",
	"entityId",
	"space",
	"currentSpace",
	"previousSpace",
	"revision",
	"itemHoldId",
	"holdId",
]);
const identityListKeys = new Set([
	"candidateItemIds",
	"itemIds",
	"missingItemIds",
	"jobIds",
]);
// Objects keyed by a Space instance identity.
const identityMapKeys = new Set([
	"atmosphereBySpace",
]);
// Protocol and bookkeeping counters with no gameplay meaning.
const excludedKeys = new Set([
	"sequence",
	"identityCursor",
	"readSequence",
	"viewRevision",
	"resetRevision",
	"boardEpoch",
	"watchId",
	"coreMs",
	"hasBoardFacts",
]);
const failureFieldNames = new Map<number, string>(
	Object.entries(Skb2.FailureField).map(([name, field]) => [
		field,
		name,
	]),
);
// Identities a scenario invents to probe refusals live above every issued value.
const unknownBase = 2 ** 52;

/** Rewrites `[code, [field, value], …]` failures as named fields so identities pair by key. */
const readFailureFn = (value: readonly unknown[]): unknown => {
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
 * One engine's identity bijection. `toCanonical` rewrites a raw value into
 * canonical identities and drops protocol counters; `toRaw` rewrites canonical
 * identities in an intent back to this engine's numbers.
 */
export const createParityIdentityFn = () => {
	const canonicalByRaw = new Map<number, number>(),
		rawByCanonical = new Map<number, number>();
	let next = 1;
	const canonicalFn = (raw: unknown): unknown => {
		if (typeof raw !== "number" || raw === 0) return raw;
		const known = canonicalByRaw.get(raw);
		if (known !== undefined) return known;
		if (raw >= unknownBase) return raw - unknownBase;
		const canonical = next++;
		canonicalByRaw.set(raw, canonical);
		rawByCanonical.set(canonical, raw);
		return canonical;
	};
	const rawFn = (canonical: unknown): unknown => {
		if (typeof canonical !== "number" || canonical === 0) return canonical;
		return rawByCanonical.get(canonical) ?? unknownBase + canonical;
	};
	const rewriteFn = (
		value: unknown,
		mapFn: (identity: unknown) => unknown,
		canonical: boolean,
	): unknown => {
		if (Array.isArray(value)) return value.map((entry) => rewriteFn(entry, mapFn, canonical));
		if (typeof value !== "object" || value === null) return value;
		const result: Record<string, unknown> = {};
		for (const key of Object.keys(value).sort()) {
			const entry: unknown = Reflect.get(value, key);
			if (canonical && excludedKeys.has(key)) continue;
			if (canonical && key === "error" && Array.isArray(entry))
				result[key] = rewriteFn(readFailureFn(entry), mapFn, canonical);
			else if (identityKeys.has(key)) result[key] = mapFn(entry);
			else if (identityListKeys.has(key) && Array.isArray(entry))
				result[key] = entry.map((identity) =>
					Array.isArray(identity) ? identity.map(mapFn) : mapFn(identity),
				);
			else if (identityMapKeys.has(key) && typeof entry === "object" && entry !== null) {
				const mapped: Record<string, unknown> = {};
				for (const space of Object.keys(entry))
					mapped[String(mapFn(Number(space)))] = rewriteFn(
						Reflect.get(entry, space),
						mapFn,
						canonical,
					);
				result[key] = mapped;
			} else result[key] = rewriteFn(entry, mapFn, canonical);
		}
		return result;
	};
	return {
		toCanonical: (value: unknown) => rewriteFn(value, canonicalFn, true),
		toRaw: (intent: ParityIntent): ParityIntent =>
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Identity rewriting keeps the intent's exact shape and replaces only numbers under identity keys.
			rewriteFn(intent, rawFn, false) as ParityIntent,
	};
};
