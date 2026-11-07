import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";

export const referenceNames = [
	"currentSpace",
	"previousSpace",
	"spaceUidByInstance",
	"board",
] as const;
const originFn = (space: string, x: number) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y: 0,
	},
});
export const referenceStateFn = (reference: (typeof referenceNames)[number], space: string) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	let path: InventoryIssueSchema.Type["path"];
	let itemId: string | undefined;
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
		case "spaceUidByInstance":
			state.spaceUidByInstance[space] = "room";
			path = [
				"spaceUidByInstance",
				space,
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
	state.items.forEach((item, index) => {
		item.location = originFn(space, index);
	});
	return {
		state,
		config,
	};
};
