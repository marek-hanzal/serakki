import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Detaches a complete Config with stable object fields, preserving authored lists and UID catalogs. */
export const normalizeGameConfigFn = <Config extends GameConfigSchema.Type>(
	config: Config,
): Config => {
	const normalized = structuredClone(config);
	const objects: object[] = [
		normalized,
	];
	for (const value of objects) {
		const entries: [
			string,
			unknown,
		][] = Object.entries(value);
		for (const [, child] of entries)
			if (child !== null && typeof child === "object") objects.push(child);
		// Catalog keys name authored identities, not fields; their values still receive normalization.
		if (
			Array.isArray(value) ||
			value === normalized.items ||
			value === normalized.music?.playlists
		)
			continue;
		entries.sort(([left], [right]) => {
			if (left === right) return 0;
			return left < right ? -1 : 1;
		});
		for (const [key] of entries) Reflect.deleteProperty(value, key);
		for (const [key, child] of entries)
			Object.defineProperty(value, key, {
				value: child,
				enumerable: true,
				configurable: true,
				writable: true,
			});
	}
	return normalized;
};
