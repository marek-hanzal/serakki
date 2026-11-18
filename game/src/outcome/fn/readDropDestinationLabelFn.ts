import { match } from "ts-pattern";
import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** A Drop names the room's explicit owner without resolving a runtime instance. */
export const readDropDestinationLabelFn = (
	destination: DropDestinationSchema.Type,
	spaces?: readonly SpaceSchema.Type[],
): string => {
	if (destination !== "previous" && destination.type === "parent") return "Parent Board";
	const label = readSpaceDestinationLabelFn(destination, spaces);
	return match(destination)
		.with(
			{
				type: "inventory",
				owner: "self",
			},
			() => `${label} · Self`,
		)
		.with(
			{
				type: "inventory",
				owner: "interaction-target",
			},
			() => `${label} · Target Item`,
		)
		.otherwise(() => label);
};
