import { Effect } from "effect";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planSpawnPlacementFx } from "./planSpawnPlacementFx";
import { readBoardPlacementLocationsFx } from "./readBoardPlacementLocationsFx";

interface PlanBoardPlacementProps extends readBoardPlacementLocationsFx.Props {
	readonly item: ItemSchema.Type;
}

export const planBoardPlacementFx = Effect.fnUntraced(function* (props: PlanBoardPlacementProps) {
	return {
		spawn: yield* planSpawnPlacementFx({
			item: props.item,
			quantity: props.quantity,
			locations: yield* readBoardPlacementLocationsFx(props),
		}),
	} satisfies PlacementPlan;
});
