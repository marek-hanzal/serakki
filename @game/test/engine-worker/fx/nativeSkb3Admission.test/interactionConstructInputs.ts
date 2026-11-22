import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* The startup Board contains only the producer. Contact definitions belong to its unspawned output. */
export const createInteractionConstructInputsFn = () => {
	const base = readCoreGameConfigFn(prepareGameConfigFn(createSessionConfigFn()));
	const output = base.items[2]!;
	const groupUid = 3002;
	const ruleGroupUid = 3003;
	const missingUid = 999;
	const apply = { uid: 3000, on: "apply", selector: { type: "item", itemUid: base.items[1]!.uid } };
	const receive = { uid: 3001, on: "receive", selector: { type: "group", groupUid } };
	const condition = {
		uid: 3004,
		root: {
			type: "group",
			uid: ruleGroupUid,
			operator: "and",
			children: [{ type: "in-space", spaceUid: base.start.currentSpaceUid }],
		},
	};
	const constructFn = (interactions: unknown) => ({
		config: {
			...base,
			groups: [{ uid: groupUid }],
			items: {
				...base.items,
				[output.uid]: { ...output, conditions: [condition], interactions },
			},
		},
		preferences: { simpleMode: false, cheats: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	});
	const invalid = [
		["UID collides with a Rule group", [{ ...apply, uid: ruleGroupUid }]],
		["non-array interaction list", apply],
		["UID collides with another definition", [{ ...apply, uid: output.uid }]],
		["unknown contact direction", [{ ...apply, on: "unknown" }]],
		["unknown selector type", [{ ...apply, selector: { type: "unknown" } }]],
		["Item selector without UID", [{ ...apply, selector: { type: "item" } }]],
		["unresolved Item selector", [{ ...apply, selector: { ...apply.selector, itemUid: missingUid } }]],
		["unresolved Group selector", [{ ...receive, selector: { ...receive.selector, groupUid: missingUid } }]],
	] as const;
	return {
		valid: constructFn([apply, receive]),
		invalid: invalid.map(([name, interactions]) => [name, constructFn(interactions)] as const),
	};
};
