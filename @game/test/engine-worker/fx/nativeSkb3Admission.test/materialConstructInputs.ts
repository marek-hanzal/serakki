import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* The producer is absent from the initial Board. Both selector catalogs are populated. */
export const createMaterialConstructInputsFn = () => {
	const config = createSessionConfigFn();
	const groupUid = 3000;
	const missingUid = 999;
	config.spaces[0]!.board = [];
	config.groups = [{ uid: groupUid, title: "Supply" }];
	config.items[2]!.groups = [groupUid];
	const base = readCoreGameConfigFn(prepareGameConfigFn(config));
	const owner = base.items[1]!;
	const recipe = owner.production!.lines[0]!;
	const itemSelector = { type: "item", itemUid: base.items[2]!.uid };
	const groupSelector = { type: "group", groupUid };
	const materialFn = (selector: typeof itemSelector | typeof groupSelector, quantity = 1) => ({
		type: "materials",
		quantity,
		query: { distance: "any", selector },
	});
	const constructFn = (input: readonly ReturnType<typeof materialFn>[]) => ({
		config: {
			...base,
			items: {
				...base.items,
				[owner.uid]: { ...owner, production: { lines: [{ ...recipe, input }] } },
			},
		},
		preferences: { simpleMode: false, cheats: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	});
	return {
		valid: constructFn([materialFn(itemSelector), materialFn(groupSelector)]),
		invalid: [
			["missing Item", constructFn([materialFn({ ...itemSelector, itemUid: missingUid })])],
			["missing Group", constructFn([materialFn({ ...groupSelector, groupUid: missingUid })])],
			["zero quantity", constructFn([materialFn(itemSelector, 0)])],
		] as const,
	};
};
