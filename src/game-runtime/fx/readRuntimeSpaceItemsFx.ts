import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Select execution owners, never a reduced world for Conditions or Outcomes. */
export const readRuntimeSpaceItemsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces: ReadonlySet<IdSchema.Type> | undefined,
) {
	if (
		spaces === undefined ||
		Object.keys(runtime.spaceUidByInstance).every((space) => spaces.has(space))
	)
		return runtime.items;
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const population = index?.readPopulationFn(runtime.items);
	if (population === undefined)
		return runtime.items.filter((item) => spaces.has(item.location.space));
	const ordinals: number[] = [];
	for (const space of spaces) ordinals.push(...(population.bySpace.get(space) ?? []));
	return ordinals.sort((a, b) => a - b).map((ordinal) => runtime.items[ordinal]);
});
