import type { z } from "zod";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** Definition titles are labels; the operation owns the meaning of its selected room. */
export const readSpaceDestinationLabelFn = (
	destination: z.infer<typeof SpaceDestinationSchema>,
	spaces?: readonly z.infer<typeof SpaceSchema>[],
): string => {
	if (destination === "previous") return "Previous Space";
	const title =
		spaces?.find(({ uid }) => uid === destination.spaceUid)?.title ??
		String(destination.spaceUid);
	return destination.type === "inventory" ? `Inventory · ${title}` : title;
};
