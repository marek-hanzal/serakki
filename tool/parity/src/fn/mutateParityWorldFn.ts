import type { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";

// A definition UID no authored content uses.
const unknownUid = 999_999;

type Path = readonly (string | number)[];

/** Paths of every numeric `*Uid` reference, excluding the definitions' own `uid` keys. */
const collectReferencesFn = (value: unknown, path: Path, found: Path[]) => {
	if (Array.isArray(value)) {
		value.forEach((entry, index) =>
			collectReferencesFn(
				entry,
				[
					...path,
					index,
				],
				found,
			),
		);
		return;
	}
	if (typeof value !== "object" || value === null) return;
	for (const key of Object.keys(value)) {
		const entry: unknown = Reflect.get(value, key);
		if (typeof entry === "number" && key.endsWith("Uid"))
			found.push([
				...path,
				key,
			]);
		else
			collectReferencesFn(
				entry,
				[
					...path,
					key,
				],
				found,
			);
	}
};

const setFn = (root: unknown, path: Path, value: unknown) => {
	let target = root;
	for (const key of path.slice(0, -1)) target = Reflect.get(Object(target), key);
	Reflect.set(Object(target), path[path.length - 1], value);
};

/**
 * One deliberately faulty variant of a world: a dangling definition reference in
 * the configuration (catalog lowering and deferred faults), or a restored Item
 * carrying a Counter the catalog does not declare. Both engines must refuse or
 * tolerate the fault with the same gameplay result.
 */
export const mutateParityWorldFn = (
	world: Pick<ParityScenarioSchema.Type, "config" | "initial">,
	seed: number,
): Pick<ParityScenarioSchema.Type, "config" | "initial"> | null => {
	const config = structuredClone(world.config);
	const initial = structuredClone(world.initial);
	if (initial.kind === "restore" && seed % 3 === 0) {
		const items = Reflect.get(Object(Reflect.get(Object(initial.checkpoint), "state")), "items");
		if (Array.isArray(items) && items.length > 0) {
			const item: unknown = items[seed % items.length];
			const counters: unknown = Reflect.get(Object(item), "counters") ?? {};
			Reflect.set(Object(counters), String(unknownUid), {
				value: 1,
			});
			Reflect.set(Object(item), "counters", counters);
			return {
				config,
				initial,
			};
		}
	}
	const references: Path[] = [];
	collectReferencesFn(config.value, [], references);
	const path = references[seed % Math.max(1, references.length)];
	if (path === undefined) return null;
	setFn(config.value, path, unknownUid);
	return {
		config,
		initial,
	};
};
