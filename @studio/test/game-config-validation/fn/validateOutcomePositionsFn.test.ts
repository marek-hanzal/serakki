import { expect, it } from "vitest";

import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { validateOutcomePositionsFn } from "~studio/game-config-validation/fn/validateOutcomePositionsFn";
import {
	createLine,
	createRootSource,
	createSimpleItem,
	prepareRootSource,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	producer: 101,
	targetSpace: 202,
	interaction: 801,
	interval: 901,
	line: 602,
} as const;

const positionedOutcome = (x: number, y: number) =>
	OutcomePlanSchema.parse({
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
					x,
					y,
				},
			},
		],
	});

it("reports Line, Interval and Apply/Receive origins outside the assigned Space on each target axis", () => {
	const outcome = positionedOutcome(2, 1);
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
	const diagnostics = validateOutcomePositionsFn(
		prepareRootSource(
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
			}),
		),
	);
	expect(
		diagnostics.map(({ code, path, source }) => ({
			code,
			path,
			source,
		})),
	).toEqual(
		[
			[
				"production",
				"lines",
				0,
				"outcome",
			],
			[
				"interval",
				0,
			],
			[
				"interactions",
				0,
				"dragged",
			],
		].flatMap((prefix) =>
			[
				"x",
				"y",
			].map((axis) => ({
				code: DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
				path: [
					"items",
					String(Uids.producer),
					...prefix,
					"outcome",
					0,
					"target",
					axis,
				],
				source: "/game/project.json",
			})),
		),
	);
});

it("rejects a missing named destination as a reference instead of applying the project dimension preset", () => {
	const snapshot = prepareRootSource(
		createRootSource({
			items: {
				[Uids.producer]: ItemSchema.parse({
					...createSimpleItem({
						uid: Uids.producer,
					}),
					interval: [
						{
							uid: Uids.interval,
							intervalMs: 100,
							// The 3x3 preset would admit this position if the missing Space fell back to it.
							...positionedOutcome(2, 2),
						},
					],
				}),
			},
		}),
	);
	expect(validateOutcomePositionsFn(snapshot)).toEqual([]);
	expect(validateConfigReferencesFn(snapshot)).toContainEqual(
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			reference: DiagnosticRecordEntityEnumSchema.enum.Space,
			referenceId: Uids.targetSpace,
		}),
	);
});
