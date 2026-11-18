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
	const config = inventoryTestConfigFn(),
		state = inventoryStateFn();
	if (reference === "currentSpace") state.currentSpace = space;
	if (reference === "previousSpace") state.previousSpace = space;
	if (reference === "spaces")
		state.spaces.push({
			id: space,
			ownerId: 9,
			creatingDef: U.room,
			activeDef: U.room,
		});
	if (reference === "board") state.items[0]!.location = originFn(space, 0);
	return {
		state,
		config,
	};
};
export const reservedStateFn = (space: number) => {
	const config = inventoryTestConfigFn(),
		state = inventoryStateFn();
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
