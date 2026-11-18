import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import { match } from "ts-pattern";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
/** Authored destination recipes retain meaning without claiming a shared Inventory instance. */
export const readGraphSpaceDestinationIdFn = (
	space: SpaceDestinationSchema.Type | DropDestinationSchema.Type,
): string =>
	match(space)
		.with(
			{
				type: "parent",
			},
			() => "destination:parent",
		)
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
