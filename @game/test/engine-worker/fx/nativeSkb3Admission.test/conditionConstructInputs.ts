import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* The startup Board contains only the producer. These Conditions belong to its unspawned output. */
export const createConditionConstructInputsFn = () => {
	const base = readCoreGameConfigFn(prepareGameConfigFn(createSessionConfigFn()));
	const output = base.items[2]!;
	const counterUid = 70;
	const missingUid = 999;
	const counter = { type: "counter", counterUid, min: 0 };
	const atmosphere = {
		type: "atmosphere-phase",
		space: { type: "space", spaceUid: base.start.currentSpaceUid },
		atmosphereUid: base.atmospheres[0]!.uid,
	};
	const group = {
		type: "group",
		uid: 3001,
		operator: "and",
		children: [counter, atmosphere],
	};
	const constructFn = (root: unknown) => ({
		config: {
			...base,
			counters: [{ uid: counterUid }],
			items: {
				...base.items,
				[output.uid]: { ...output, conditions: [{ uid: 3000, root }] },
			},
		},
		preferences: { simpleMode: false, cheats: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	});
	const invalid = [
		["empty group", { ...group, children: [] }],
		["malformed Counter limit", { ...counter, min: "zero" }],
		["unknown rule type", { type: "unknown-rule" }],
		["unknown Counter in a numeric rule", { ...counter, counterUid: missingUid }],
		["unknown Counter in has-counter", { type: "has-counter", counterUid: missingUid }],
		[
			"unknown Item in range",
			{
				type: "range",
				min: 1,
				query: { distance: "spaces", selector: { type: "item", itemUid: missingUid } },
			},
		],
		[
			"unknown Group in pattern",
			{
				type: "pattern",
				cells: [{ dx: 1, dy: 0, expect: { type: "group", groupUid: missingUid } }],
			},
		],
		["unknown Space in in-space", { type: "in-space", spaceUid: missingUid }],
		[
			"unknown named Space in an Atmosphere rule",
			{ ...atmosphere, space: { type: "space", spaceUid: missingUid } },
		],
		["unknown Atmosphere", { ...atmosphere, atmosphereUid: missingUid }],
		["unknown phase in a known Atmosphere", { ...atmosphere, phaseUid: missingUid }],
	] as const;
	return {
		valid: constructFn(group),
		invalid: invalid.map(([name, root]) => [name, constructFn(root)] as const),
	};
};
