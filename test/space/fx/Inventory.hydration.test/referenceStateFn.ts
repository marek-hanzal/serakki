import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";

export const referenceNames = [
	"currentSpace",
	"previousSpace",
	"spaceUidByInstance",
	"board",
	"outbound-origin",
	"returning-origin",
	"returnFrom",
	"terminal-origin",
] as const;

const originFn = (space: string, x: number) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y: 0,
	},
});

const departOwnerFn = (state: StateSchema.Type, config: GameConfigSchema.Type, space: string) => {
	config.items.warehouse!.units = {
		amount: 1,
		lines: [],
	};
	state.items[0]!.remainingUnits = 0;
	state.items[0]!.location = {
		scope: "terminal",
		origin: originFn(space, 0),
	};
	state.jobs = [
		{
			id: "departed-job",
			ownerItemId: "first",
			lineUid: "enter",
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "enter",
			}),
			durationMs: 100,
			remainingMs: 100,
			terminalCause: "depleted",
		},
	];
};

export const referenceStateFn = (reference: (typeof referenceNames)[number], space: string) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	let path: InventoryIssueSchema.Type["path"];
	let itemId: string | undefined;
	// biome-ignore lint/plugin/no-switch: Each reference names a distinct persisted location; its exact path is part of the admission regression.
	switch (reference) {
		case "currentSpace":
			state.currentSpace = space;
			path = [
				"currentSpace",
			];
			break;
		case "previousSpace":
			state.previousSpace = space;
			path = [
				"previousSpace",
			];
			break;
		case "spaceUidByInstance":
			state.spaceUidByInstance = {
				...state.spaceUidByInstance,
				[space]: "room",
			};
			path = [
				"spaceUidByInstance",
				String(space),
			];
			break;
		case "board":
			state.items[0]!.location = originFn(space, 0);
			path = [
				"items",
				0,
				"location",
				"space",
			];
			itemId = "first";
			break;
		case "outbound-origin":
			config.items.warehouse!.lines[0]!.input = [
				{
					type: "materials",
					mode: "consume",
					query: {
						selector: {
							type: "item",
							itemUid: "token",
						},
						distance: "far",
					},
					quantity: {
						min: 1,
						max: 1,
					},
				},
			];
			state.items[2]!.location = {
				scope: "delivery",
				phase: "outbound",
				generation: 0,
				remainingDurationMs: 100,
				origin: originFn(space, 2),
				target: {
					kind: "line-input",
					ownerItemId: "second",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "enter",
					}),
					inputIndex: 0,
				},
			};
			path = [
				"items",
				2,
				"location",
				"origin",
				"space",
			];
			itemId = "cargo";
			break;
		case "returning-origin":
		case "returnFrom":
			state.items[2]!.location = {
				scope: "delivery",
				phase: "returning",
				generation: 0,
				remainingDurationMs: 100,
				origin: originFn(
					reference === "returning-origin"
						? space
						: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
					2,
				),
				returnFrom: originFn(
					reference === "returnFrom"
						? space
						: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
					3,
				),
			};
			path = [
				"items",
				2,
				"location",
				reference === "returnFrom" ? "returnFrom" : "origin",
				"space",
			];
			itemId = "cargo";
			break;
		case "terminal-origin":
			departOwnerFn(state, config, space);
			path = [
				"items",
				0,
				"location",
				"origin",
				"space",
			];
			itemId = "first";
			break;
	}
	return {
		state,
		config,
		path,
		itemId,
	};
};

export const reservedStateFn = (space: string) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.currentSpace = space;
	state.previousSpace = space;

	departOwnerFn(state, config, space);
	state.items[1]!.location = originFn(space, 1);
	state.items[2]!.location = {
		scope: "delivery",
		phase: "returning",
		generation: 0,
		remainingDurationMs: 100,
		origin: originFn(space, 2),
		returnFrom: originFn(space, 3),
	};
	return {
		state,
		config,
	};
};
