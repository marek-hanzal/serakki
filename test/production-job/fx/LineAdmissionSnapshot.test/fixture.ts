import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

export const line = LineSchema.parse({
	...constantLineConditions,
	uid: "line",
	title: "Work",
	runtimeMs: 0,
	input: [],

	default: true,
});
export const definition = ItemSchema.parse({
	uid: "owner",
	progress: "default",
	title: "Owner",
	lines: [
		line,
	],
	maxQueueSize: 3,
	artwork: {
		scale: 1,
		materialUid: "art",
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
	location: LocationSchema.Type = board,
	item = definition,
): RuntimeItemSchema.Type => ({
	id,
	location,
	item,
	revision: "unchanged",
});
export const inputFn = (
	ownerItemId: string,
	lineUid = line.uid,
	inputIndex = 0,
): LocationSchema.Type => ({
	scope: "input",
	ownerItemId,
	lineUid,
	inputIndex,
});
export const deliveryFn = (id: string, ownerItemId: string, lineUid = line.uid, inputIndex = 0) =>
	itemFn(id, {
		scope: "delivery",
		phase: "outbound",
		generation: 0,
		remainingDurationMs: 100,
		origin: board,
		target: {
			kind: "line-input",
			ownerItemId,
			lineUid,
			inputIndex,
		},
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
	defaultLineByOwnerItemId: {},
});

// Duplicate identities and malformed owner references exercise resolver precedence without engine admission.
export const identityRuntimeFn = () => {
	const firstLine = {
		...line,
		title: "First configured line",
	};
	const first = itemFn("owner", board, {
		...definition,
		lines: [
			firstLine,
			{
				...line,
				title: "Second configured line",
			},
		],
	});
	return {
		first,
		firstLine,
		runtime: runtimeFn([
			first,
			itemFn("owner", inputFn("absent")),
			itemFn("held-owner", inputFn("absent")),
		]),
	};
};
