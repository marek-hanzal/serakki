import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import {
	createOutput,
	createProducerItem,
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const createFiniteItem = (id: string) =>
	ItemSchema.parse({
		...createSimpleItem(id),

		units: {
			amount: 10,
			lines: [],
		},
	});

const diagnostics = async (
	items: Record<string, unknown>,
	catalogs: Pick<GameConfigSchema.Type, "ruleSets" | "conditions"> = {
		ruleSets: [],
		conditions: [],
	},
) => {
	const source = createRootSource({
		items,
	});
	return (
		await Effect.runPromise(
			compileGameSourcesFx([
				{
					...source,
					value: {
						...source.value,
						ruleSets: [
							...(source.value.ruleSets ?? []),
							...catalogs.ruleSets,
						],
						conditions: [
							...(source.value.conditions ?? []),
							...catalogs.conditions,
						],
					},
				},
			]),
		)
	).diagnostics.filter(({ code }) => code.startsWith("units:"));
};

const chanceOutput = (itemUid: string, chance: number) =>
	OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "chance",
					chance,
					outcome: [
						{
							type: "item",
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	]);

describe("validateUnitRenewalFn", () => {
	it("does not count a zero-chance output as recreation", async () => {
		const units = createFiniteItem("item:units");
		const producer = createProducerItem({
			id: "item:producer",
			outcome: chanceOutput(units.uid, 0),
		});

		expect(
			await diagnostics({
				[units.uid]: units,
				[producer.uid]: producer,
			}),
		).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.UnitRenewalMissing,
			}),
		]);
	});

	it("requires an unconditional eligible set before claiming guaranteed renewal", async () => {
		const units = createFiniteItem("item:units");
		const output = createOutput([
			{
				itemUid: units.uid,
			},
		]);
		const liveRequirement = {
			ruleSets: [
				{
					uid: "ruleset:units-present",
					title: "Finite Item present",
					rules: [
						{
							type: "exists",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: units.uid,
								},
							},
							not: false,
						},
					],
				},
			],
			conditions: [
				{
					uid: "condition:units-present",
					title: "Finite Item present",
					ruleSets: [
						{
							ruleSetUid: "ruleset:units-present",
							not: false,
						},
					],
				},
			],
		} satisfies Pick<GameConfigSchema.Type, "ruleSets" | "conditions">;
		const conditionalSet: RollSetSchema.Type = {
			...output[0],
			enable: "condition:units-present",
		};
		const producer = createProducerItem({
			id: "item:producer",
			outcome: [
				conditionalSet,
			],
		});
		expect(
			await diagnostics(
				{
					[units.uid]: units,
					[producer.uid]: producer,
				},
				liveRequirement,
			),
		).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.UnitRenewalStochastic,
			}),
		]);
		const fallback = createProducerItem({
			id: producer.uid,
			outcome: [
				conditionalSet,
				output[0],
			],
		});
		expect(
			await diagnostics(
				{
					[units.uid]: units,
					[fallback.uid]: fallback,
				},
				liveRequirement,
			),
		).toEqual([]);
		for (const gate of [
			{
				enable: "condition:never",
			},
			{
				disable: "condition:always",
			},
		]) {
			const disabled = createProducerItem({
				id: producer.uid,
				outcome: [
					{
						...conditionalSet,
						...gate,
					},
				],
			});
			expect(
				await diagnostics(
					{
						[units.uid]: units,
						[disabled.uid]: disabled,
					},
					liveRequirement,
				),
			).toEqual([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.UnitRenewalMissing,
				}),
			]);
		}
	});

	it("warns when recreation is only stochastic", async () => {
		const units = createFiniteItem("item:units");
		const producer = createProducerItem({
			id: "item:producer",
			outcome: chanceOutput(units.uid, 0.5),
		});

		expect(
			await diagnostics({
				[units.uid]: units,
				[producer.uid]: producer,
			}),
		).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.UnitRenewalStochastic,
			}),
		]);
	});

	it("accepts a guaranteed recreation path and suppresses weaker warnings", async () => {
		const units = createFiniteItem("item:units");
		const guaranteed = createProducerItem({
			id: "item:guaranteed",
			outcome: createOutput([
				{
					itemUid: units.uid,
				},
			]),
		});
		const stochastic = createProducerItem({
			id: "item:stochastic",
			outcome: chanceOutput(units.uid, 0.5),
		});

		expect(
			await diagnostics({
				[units.uid]: units,
				[guaranteed.uid]: guaranteed,
				[stochastic.uid]: stochastic,
			}),
		).toEqual([]);
	});
});
