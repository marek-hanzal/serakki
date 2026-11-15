import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";

export const referenceNames = [
	"currentSpace",
	"previousSpace",
	"spaces",
	"board",
] as const;
const originFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
export const referenceStateFn = (reference: (typeof referenceNames)[number], space: number) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	let path: InventoryIssueSchema.Type["path"];
	let itemId: number | undefined;
	// biome-ignore lint/plugin/no-switch: These exact persisted references have independently observable admission paths.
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
		case "spaces":
			itemId = 9;
			state.spaces.push({
				id: space,
				ownerId: itemId,
				creatingDef: U.room,
				activeDef: U.room,
			});
			path = [
				"spaces",
				state.spaces.length - 1,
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
			itemId = state.items[0]!.id;
			break;
	}
	return {
		state,
		config,
		path,
		itemId,
	};
};

export const reservedStateFn = (space: number) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.currentSpace = space;
	state.previousSpace = space;
	state.items.forEach((item, index) => {
		item.location = originFn(space, index);
	});
	return {
		state,
		config,
	};
};
