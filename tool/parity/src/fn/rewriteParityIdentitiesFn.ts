import { ParityIdentityKeys } from "~parity/constant/ParityIdentityKeys";

/**
 * A copy of `value` whose identities (by key, see `ParityIdentityKeys`) pass through
 * `mapFn`. With `canonical`, protocol counters are dropped, keys are visited in sorted
 * order so identities meet `mapFn` in an engine-independent order, and `prepareFn`
 * may reshape a key's value first (failure reference tuples).
 */
export const rewriteParityIdentitiesFn = (
	value: unknown,
	mapFn: (identity: unknown) => unknown,
	canonical: boolean,
	prepareFn: (key: string, entry: unknown) => unknown = (_, entry) => entry,
): unknown => {
	if (Array.isArray(value))
		return value.map((entry) => rewriteParityIdentitiesFn(entry, mapFn, canonical, prepareFn));
	if (typeof value !== "object" || value === null) return value;
	const result: Record<string, unknown> = {};
	const keys = canonical ? Object.keys(value).sort() : Object.keys(value);
	for (const key of keys) {
		if (canonical && ParityIdentityKeys.excluded.has(key)) continue;
		const entry = prepareFn(key, Reflect.get(value, key));
		if (ParityIdentityKeys.identities.has(key)) result[key] = mapFn(entry);
		else if (ParityIdentityKeys.identityLists.has(key) && Array.isArray(entry))
			result[key] = entry.map((identity) =>
				Array.isArray(identity) ? identity.map(mapFn) : mapFn(identity),
			);
		else if (
			ParityIdentityKeys.identityMaps.has(key) &&
			typeof entry === "object" &&
			entry !== null
		) {
			const mapped: Record<string, unknown> = {};
			for (const space of Object.keys(entry))
				mapped[String(mapFn(Number(space)))] = rewriteParityIdentitiesFn(
					Reflect.get(entry, space),
					mapFn,
					canonical,
					prepareFn,
				);
			result[key] = mapped;
		} else result[key] = rewriteParityIdentitiesFn(entry, mapFn, canonical, prepareFn);
	}
	return result;
};
