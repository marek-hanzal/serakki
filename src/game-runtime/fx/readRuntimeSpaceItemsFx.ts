import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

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
	const physical = yield* createItemPhysicalContextReaderFx(runtime);
	const ordinals: number[] = [];
	if (population === undefined) {
		for (let ordinal = 0; ordinal < runtime.items.length; ordinal++) {
			const item = runtime.items[ordinal];
			const origin = readPhysicalRootOriginFn(item.location);
			if (spaces.has((origin ?? (yield* physical.readFx(item)).origin).space))
				ordinals.push(ordinal);
		}
	} else {
		for (const space of spaces) ordinals.push(...(population.bySpace.get(space) ?? []));
		for (const ordinal of population.held) {
			if (spaces.has((yield* physical.readFx(runtime.items[ordinal])).origin.space))
				ordinals.push(ordinal);
		}
		ordinals.sort((a, b) => a - b);
	}
	return ordinals.map((ordinal) => runtime.items[ordinal]);
});
