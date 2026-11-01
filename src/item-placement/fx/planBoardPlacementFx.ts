import { Effect } from "effect";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planSpawnPlacementFx } from "./planSpawnPlacementFx";
import { readBoardPlacementLocationsFx } from "./readBoardPlacementLocationsFx";

export const planBoardPlacementFx = Effect.fn("planBoardPlacementFx")(function* (props: {
	readonly item: ItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly placement: PlacementSchema.Type;
	readonly quantity: PositiveIntegerSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	return {
		spawn: yield* planSpawnPlacementFx({
			item: props.item,
			quantity: props.quantity,
			locations: yield* readBoardPlacementLocationsFx(props),
		}),
	} satisfies PlacementPlan;
});
