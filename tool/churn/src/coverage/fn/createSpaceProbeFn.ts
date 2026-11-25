import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { SpaceProbe } from "../constant/SpaceProbe";

/** The original layout and its replacement use the same Item definition and availability gates. */
export const createSpaceProbeFn = () =>
	({
		...itemFn(Uids.resetMarker, "Sealed warehouse marker"),
		ui: "production",
		conditions: SpaceProbe.map(({ spaceUid, conditionUid, title }) => ({
			uid: conditionUid,
			title,
			root: {
				type: "in-space" as const,
				spaceUid,
			},
		})),
		production: {
			lines: SpaceProbe.map(({ conditionUid, lineUid, title }) => ({
				...lineFn(lineUid, title, [], []),
				available: conditionUid,
			})),
		},
	}) satisfies z.input<ItemSchema>;
