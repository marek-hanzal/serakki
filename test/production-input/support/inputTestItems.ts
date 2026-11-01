import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

const simpleItem = ({ id }: { id: string }) => {
	return ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...constantConditions,
		uid: id,
		progress: "default",
		title: id,
		description: id,
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		lines: [],
	});
};

export const inputTestItems = {
	water: simpleItem({
		id: "item:water",
	}),
	log: simpleItem({
		id: "item:log",
	}),
};

export const runtimeInputTestItem = ({
	id,
	itemId,
}: {
	id: string;
	itemId: keyof typeof inputTestItems;
}) => {
	return {
		id,
		item: inputTestItems[itemId],
		location: {
			scope: "board" as const,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},

		revision: `revision:${id}`,
	} satisfies RuntimeItemSchema.Type;
};
