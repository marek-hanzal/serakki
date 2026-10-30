import { match } from "ts-pattern";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
/** Authored destination recipes retain meaning without claiming a shared Inventory instance. */
export const readGraphSpaceDestinationIdFn = (space: SpaceDestinationSchema.Type): string =>
	match(space)
		.with("previous", () => "destination:previous")
		.with(
			{
				type: "space",
			},
			({ spaceUid }) => `space:${spaceUid}`,
		)
		.with(
			{
				type: "inventory",
			},
			({ spaceUid }) => `destination:inventory:${spaceUid}`,
		)
		.exhaustive();
