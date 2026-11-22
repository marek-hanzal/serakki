import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* The producer has no live instance at startup. Both Condition definitions are valid. */
export const createRecipeConstructInputsFn = () => {
	const config = createSessionConfigFn();
	config.spaces[0]!.board = [];
	const base = readCoreGameConfigFn(prepareGameConfigFn(config));
	const owner = base.items[1]!;
	const other = base.items[2]!;
	const production = owner.production!;
	const line = production.lines[0]!;
	const ownerCondition = 3000;
	const foreignCondition = 3001;
	const missingCondition = 3002;
	const root = { type: "in-space", spaceUid: base.start.currentSpaceUid, not: false } as const;
	const localGates = { available: ownerCondition, runWhile: ownerCondition, visible: ownerCondition };
	const constructFn = (gates: typeof localGates) => ({
		config: {
			...base,
			items: {
				[owner.uid]: {
					...owner,
					conditions: [{ uid: ownerCondition, root }],
					production: { ...production, lines: [{ ...line, ...gates }] },
				},
				[other.uid]: { ...other, conditions: [{ uid: foreignCondition, root }] },
			},
		},
		preferences: { simpleMode: false, cheats: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	});
	return {
		valid: constructFn(localGates),
		invalid: (["available", "runWhile", "visible"] as const).flatMap((field) => [
			[`${field} is missing`, constructFn({ ...localGates, [field]: missingCondition })],
			[`${field} belongs to another Item`, constructFn({ ...localGates, [field]: foreignCondition })],
		] as const),
	};
};
