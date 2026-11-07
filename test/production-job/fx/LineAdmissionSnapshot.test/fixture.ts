import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

export const line = LineSchema.parse({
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
				runtimeMs: {
					base: 0,
				},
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

// Duplicate identities and malformed owner references exercise resolver precedence without engine admission.
export const identityRuntimeFn = () => {
	const firstLine = {
		...line,
		title: "First configured line",
	};
	const first = itemFn("owner", board, {
		...definition,

		production: {
			maxQueueSize: 1,
			defaultLineUid: "line",
			lines: [
				{
					...firstLine,
					uid: "line",
					runtimeMs: {
						base: 0,
					},
					ui: "default",
				},
				{
					...firstLine,
					uid: "line",
					runtimeMs: {
						base: 0,
					},
					ui: "default",
				},
			],
		},
	});
	return {
		first,
		firstLine,
		runtime: runtimeFn([
			first,
			itemFn("owner"),
		]),
	};
};
