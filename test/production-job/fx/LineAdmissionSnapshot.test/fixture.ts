import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

export const line = ProductionLineSchema.parse({
	runtimeMs: 0,
	uid: "line",
	title: "Work",
	input: [],
});
export const definition = ItemSchema.parse({
	ui: "simple-production",
	trigger: "open",
	...timeConditions,
	uid: "owner",
	progress: "default",
	title: "Owner",
	artwork: {
		scale: 1,
		materialUid: "art",
	},

	production: {
		maxQueueSize: 3,
		defaultLineUid: "line",
		lines: [
			{
				...line,
				uid: "line",
				runtimeMs: 0,
				ui: "default",
			},
		],
	},
});
export const board = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;
export const itemFn = (
	id: string,
	location: BoardLocationSchema.Type = board,
	item = definition,
): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: "unchanged",
});
export const runtimeFn = (items: RuntimeItemSchema.Type[]): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items,
	jobs: [],
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
});
