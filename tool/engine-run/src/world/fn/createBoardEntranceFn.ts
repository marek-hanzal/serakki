import type { ItemSchema } from "../../../../../@game/src/item-definition/schema/ItemSchema";

/** Gives synthetic Boards global addresses without changing their runtime population. */
export const createBoardEntranceFn = (
	uid: number,
	materialUid: number,
	spaceUids: readonly number[],
): ItemSchema.Type => ({
	uid,
	title: "Board entrances",
	ui: "production",
	trigger: "open",
	conditions: [],
	artwork: {
		materialUid,
		scale: 1,
	},
	production: {
		lines: [
			{
				uid: uid + 1,
				title: "Tour the Boards",
				input: [],
				runtimeMs: 0,
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: spaceUids.map((spaceUid) => ({
						type: "space",
						space: {
							type: "space",
							spaceUid,
						},
					})),
				},
			},
		],
	},
});
