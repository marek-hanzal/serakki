import { Effect } from "effect";
import { expect, it } from "vitest";

import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";
import {
	createLine,
	createProducerItem,
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	owner: 101,
	line: 601,
	interval: 901,
	condition: 1101,
	missing: 999,
} as const;

const sequenceFn = (outcome: Record<string, unknown>) =>
	OutcomePlanSchema.parse({
		type: "sequence",
		outcome: [
			outcome,
		],
	});

// Studio writes block these Game reference families; other families have their own write owners.
it.each([
	{
		name: "Production binding Condition",
		reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
		item: createProducerItem({
			uid: Uids.owner,
			lines: [
				{
					...createLine({
						uid: Uids.line,
					}),
					visible: Uids.missing,
				},
			],
		}),
	},
	{
		name: "Order Production",
		reference: DiagnosticRecordEntityEnumSchema.enum.Production,
		item: createProducerItem({
			uid: Uids.owner,
			lines: [
				createLine({
					uid: Uids.line,
					outcome: sequenceFn({
						type: "order",
						target: {
							type: "self",
						},
						productionUid: Uids.missing,
					}),
				}),
			],
		}),
	},
	{
		name: "Atmosphere Outcome",
		reference: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
		item: {
			...createSimpleItem({
				uid: Uids.owner,
			}),
			interval: [
				{
					uid: Uids.interval,
					intervalMs: 100,
					...sequenceFn({
						type: "atmosphere",
						durationMs: 60_000,
						atmosphereUid: Uids.missing,
					}),
				},
			],
		},
	},
	{
		name: "Condition Rule Item",
		reference: DiagnosticRecordEntityEnumSchema.enum.Item,
		item: createSimpleItem({
			uid: Uids.owner,
			conditions: [
				{
					uid: Uids.condition,
					title: "Arrangement",
					root: {
						type: "pattern",
						not: false,
						cells: [
							{
								dx: 1,
								dy: 0,
								expect: {
									type: "item",
									itemUid: Uids.missing,
								},
							},
						],
					},
				},
			],
		}),
	},
])("rejects a dangling $name reference as a write blocker", async ({ reference, item }) => {
	const config = prepareGameConfigFn(
		createRootSource({
			items: {
				[Uids.owner]: item,
			},
		}).value,
	);
	const failure = await Effect.runPromise(
		assertConditionReferencesFx(config, "replace-config").pipe(Effect.flip),
	);
	expect(failure).toBeInstanceOf(ProjectRepositoryError);
	expect(failure.diagnostics).toEqual([
		expect.objectContaining({
			reference,
			referenceId: Uids.missing,
		}),
	]);
});
