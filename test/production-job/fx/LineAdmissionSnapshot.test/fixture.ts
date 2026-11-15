import { timeConditions } from "~test/condition/support/timeConditions";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

export const LineSnapshotTestUids = {
	owner: 11,
	line: 101,
	material: 201,
	home: 301,
} as const;
export const LineSnapshotRuntimeIds = {
	space: 1,
	owner: 2,
	revision: 3,
} as const;
const U = LineSnapshotTestUids;
const R = LineSnapshotRuntimeIds;
export const line = ProductionLineSchema.parse({
	outcome: {
		type: "sequence",
		outcome: [],
	},
	runtimeMs: 0,
	uid: U.line,
	title: "Work",
	input: [],
});
export const definition = ItemSchema.parse({
	ui: "detail",
	trigger: "open",
	...timeConditions({
		daytime: 1001,
		daytimeRuleSet: 1002,
		nighttime: 1003,
		nighttimeRuleSet: 1004,
	}),
	uid: U.owner,
	title: "Owner",
	artwork: {
		scale: 1,
		materialUid: U.material,
	},

	production: {
		lines: [
			{
				...line,
				uid: U.line,
				runtimeMs: 0,
				ui: "default",
			},
		],
	},
});
export const board = {
	space: R.space,
	position: {
		x: 0,
		y: 0,
	},
} as const;
export const itemFn = (
	id: RuntimeIdSchema.Type,
	location: BoardLocationSchema.Type = board,
	item = definition,
): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: R.revision,
});
export const runtimeFn = (items: RuntimeItemSchema.Type[]): RuntimeSchema.Type => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: R.space,
	entrySeen: false,
	spaces: [
		{
			id: R.space,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
	],
	items,
	jobs: [],
});
