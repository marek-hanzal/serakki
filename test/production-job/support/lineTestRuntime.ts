import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const lineTestConfig = GameConfigSchema.parse({
	materials: [
		"artwork:source",
		"artwork:permit",
		"artwork:booster",
		"artwork:blocker",
	].map((uid) => createTestMaterial(uid, uid)),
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
		id: "game:line-test",
		title: "Line test",
		board: {
			width: 10,
			height: 10,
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
		source: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "source",
			progress: "default",
			title: "Source",
			description: "A line origin.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
			lines: [],
		},
		permit: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "permit",
			progress: "default",
			title: "Permit",
			description: "Allows a product line.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:permit",
			},
			lines: [],
		},
		booster: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "booster",
			progress: "default",
			title: "Booster",
			description: "Changes a product-line runtime.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:booster",
			},
			lines: [],
		},
		blocker: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "blocker",
			progress: "default",
			title: "Blocker",
			description: "Disables and hides a product line.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:blocker",
			},
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "initial",
			title: "initial",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
	],
});

export const existsWhen = (itemUid: string) => {
	return {
		query: {
			distance: "far" as const,
			selector: {
				itemUid,
				type: "item" as const,
			},
		},
		type: "exists" as const,
	};
};

export const createOriginFx = () => {
	return spawnItemFx({
		id: "origin",
		itemUid: "source",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 5,
				y: 5,
			},
		},
	});
};

export const placeLineTestItemFx = ({
	itemUid,
	x,
}: {
	itemUid: "permit" | "booster" | "blocker";
	x: number;
}) => {
	return spawnItemFx({
		id: itemUid,
		itemUid,
		location: {
			scope: "board" as const,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x,
				y: 0,
			},
		},
	});
};
