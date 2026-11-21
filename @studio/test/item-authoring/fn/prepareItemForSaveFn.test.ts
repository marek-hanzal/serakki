import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { validateOutcomePositionsFn } from "~studio/game-config-validation/fn/validateOutcomePositionsFn";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";
import {
	createLine,
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	producer: 101,
	targetSpace: 202,
	interaction: 801,
	interval: 901,
	line: 602,
} as const;

it("rejects out-of-Space Line, Interval and Apply/Receive origins at the fields the build blocks", () => {
	const outcome = OutcomePlanSchema.parse({
		type: "sequence",
		outcome: [
			{
				subject: "item",
				type: "item",
				itemUid: Uids.producer,
				quantity: {
					min: 1,
					max: 1,
				},
				target: {
					type: "position",
					spaceUid: Uids.targetSpace,
					x: 2,
					y: 1,
				},
			},
		],
	});
	const item = ItemSchema.parse({
		...createSimpleItem({
			uid: Uids.producer,
		}),
		interactions: [
			{
				uid: Uids.interaction,
				on: "apply",
				selector: {
					type: "item",
					itemUid: Uids.producer,
				},
				dragged: InteractionBranchSchema.parse(outcome),
			},
		],
		interval: [
			{
				uid: Uids.interval,
				intervalMs: 100,
				...outcome,
			},
		],
		production: {
			lines: [
				createLine({
					uid: Uids.line,
					outcome,
				}),
			],
		},
	});
	const config = prepareGameConfigFn(
		createRootSource({
			items: {
				[Uids.producer]: item,
			},
			spaces: [
				{
					atmosphereUid: ValidationTestUids.defaultAtmosphere,
					mask: [],
					uid: Uids.targetSpace,
					title: "Target",
					width: 2,
					height: 1,
					board: [],
				},
			],
			start: {
				timeOfDayMs: 43_200_000,
				currentSpaceUid: Uids.targetSpace,
				initialSpaceUids: [
					Uids.targetSpace,
				],
			},
		}).value,
	);
	const blocked = validateOutcomePositionsFn({
		config,
		provenance: prepareGameSourceProvenanceFn({
			items: {},
		}),
	});
	expect(blocked).toHaveLength(6);
	const prepared = prepareItemForSaveFn({
		candidate: item,
		config,
	});
	if (prepared.success) throw new Error("Expected form rejection.");
	expect(prepared.issues.map(({ path }) => path)).toEqual(
		blocked.map(({ path }) => path.slice(2)),
	);
});
