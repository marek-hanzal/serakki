import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Gives fixture Boards an ordinary global address without placing a new runtime Item on them. */
export const withTestSpaceEntrancesFn = (
	config: GameConfigSchema.Type,
	spaceUids: readonly number[],
): GameConfigSchema.Type => {
	const uid = 4_000_000_000;
	const material = config.materials[0];
	if (material === undefined) throw new Error("The entrance fixture requires a Material.");
	const entrance: ItemSchema.Type = {
		uid,
		title: "Fixture entrances",
		ui: "production",
		trigger: "open",
		conditions: [],
		artwork: {
			materialUid: material.uid,
			scale: 1,
		},
		production: {
			lines: spaceUids.map((spaceUid, index) => ({
				uid: uid + index + 1,
				title: "Enter Board",
				runtimeMs: 0,
				ui: "default",
				input: [],
				outcome: {
					type: "sequence",
					outcome: [
						{
							type: "space",
							space: {
								type: "space",
								spaceUid,
							},
						},
					],
				},
			})),
		},
	};
	return {
		...config,
		items: {
			...config.items,
			[uid]: entrance,
		},
	};
};
