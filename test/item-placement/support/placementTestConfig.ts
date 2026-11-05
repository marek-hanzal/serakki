import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const simpleItem = ({ id }: { id: string }) => {
	return {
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
	} as const;
};

export const placementTestConfig = GameConfigSchema.parse({
	materials: [
		"origin",
		"blocker",
		"log",
		"board-only",
		"limited",
		"replacement",
		"permit",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:placement",
		title: "Placement",
		board: {
			width: 4,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		origin: simpleItem({
			id: "origin",
		}),
		blocker: simpleItem({
			id: "blocker",
		}),
		log: simpleItem({
			id: "log",
		}),
		"board-only": simpleItem({
			id: "board-only",
		}),
		limited: simpleItem({
			id: "limited",
		}),
		replacement: simpleItem({
			id: "replacement",
		}),
		permit: simpleItem({
			id: "permit",
		}),
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 4,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-7",
			title: "room-7",
			width: 4,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 4,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

export const boardLocation = (x: number) => {
	return {
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
		scope: "board" as const,
	};
};

export const configuredDrop = ({
	itemId,
	placement,
	quantity,
}: {
	itemId: string;
	placement: ItemOutcomeSchema.Type["placement"];
	quantity: number;
}) => {
	return {
		subject: "item" as const,
		type: "item" as const,
		itemUid: itemId,
		placement,
		quantity: {
			min: quantity,
			max: quantity,
		},
		...constantOutcomeConditions,
	} satisfies ItemOutcomeSchema.Type;
};

export const configuredOutput = (
	outcome: [
		ItemOutcomeSchema.Type,
		...ItemOutcomeSchema.Type[],
	],
) => {
	return {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						outcome,
						chance: 1,
					},
				],
			},
		],
	} satisfies OutcomeTableSchema.Type;
};
