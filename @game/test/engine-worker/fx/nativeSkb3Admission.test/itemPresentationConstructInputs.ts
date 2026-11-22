import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* Only the producer is on the initial Board. The Artwork belongs to its unspawned output. */
export const createItemPresentationConstructInputsFn = () => {
	const base = readCoreGameConfigFn(prepareGameConfigFn(createSessionConfigFn()));
	const producer = base.items[1]!;
	const output = base.items[2]!;
	const localUid = 3000;
	const foreignUid = 3001;
	const missingUid = 3002;
	const root = { type: "in-space", spaceUid: base.start.currentSpaceUid };
	const alternative = { conditionUid: localUid, materialUid: output.artwork.materialUid };
	const artwork = { materialUid: output.artwork.materialUid, alternatives: [alternative] };
	const recipe = producer.production!.lines[0]!;
	const production = { lines: [{ ...recipe, uid: 3003 }, { ...recipe, uid: 3004 }] };
	const constructFn = (overrides: Record<string, unknown>) => ({
		config: {
			...base,
			items: {
				[producer.uid]: { ...producer, conditions: [{ uid: foreignUid, root }] },
				[output.uid]: {
					...output,
					conditions: [{ uid: localUid, root }],
					artwork,
					...overrides,
				},
			},
		},
		preferences: { simpleMode: false, cheats: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	});
	const invalid = [
		["action UI without a Recipe", { ui: "action" }],
		["action trigger with several Recipes", { trigger: "action", production }],
		["unknown UI", { ui: "unknown" }],
		["unknown trigger", { trigger: "unknown" }],
		["missing base Artwork Material", { artwork: { alternatives: artwork.alternatives } }],
		["malformed Artwork alternative list", { artwork: { ...artwork, alternatives: true } }],
		["invalid alternative Material UID", { artwork: { ...artwork, alternatives: [{ ...alternative, materialUid: 0 }] } }],
		["missing alternative Condition", { artwork: { ...artwork, alternatives: [{ ...alternative, conditionUid: missingUid }] } }],
		["foreign alternative Condition", { artwork: { ...artwork, alternatives: [{ ...alternative, conditionUid: foreignUid }] } }],
	] as const;
	return {
		valid: constructFn({}),
		invalid: invalid.map(([name, overrides]) => [name, constructFn(overrides)] as const),
	};
};
