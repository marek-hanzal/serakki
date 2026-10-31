import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Compile the real start boundary before proving blocked work preserves Units and material. */
export const createLineRuntimeAdmissionConfigFx = Effect.fn("createLineRuntimeAdmissionConfigFx")(
	function* (mode: "disable" | "unsafe-duration" | "nonfinite-duration" = "disable") {
		const modifiesDuration = mode !== "disable";
		const owner = ItemSchema.parse({
			...createSimpleItem("owner"),
			lines: [
				{
					...createLine({
						uid: "line:bounded",
					}),
					disable: modifiesDuration ? "condition:never" : "condition:blocked",
					input: [
						{
							type: "units",
							units: {
								cost: 1,
								from: "self",
							},
							query: {
								distance: "self",
								selector: {
									type: "item",
									itemUid: "owner",
								},
							},
						},
						{
							type: "materials",
							mode: "consume",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "water",
								},
							},
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: "line:bounded",
						lineUid: "line:bounded",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
						influences: modifiesDuration
							? [
									"influence:bounded",
								]
							: undefined,
					},
				],
			},
			units: {
				amount: 2,
				lines: [],
			},
		});
		const modifier = ItemSchema.parse({
			...createSimpleItem("modifier"),
			lines: [
				createLine({
					uid: "remove:modifier",
					outcome: [
						{
							...constantOutcomeConditions,
							weight: 1,
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "remove",
											...constantOutcomeConditions,
										},
									],
								},
							],
						},
					],
				}),
			],
			lifetime: {
				durationMs: 200,
				lines: [
					{
						lineUid: "remove:modifier",
						weight: 1,
					},
				],
			},
		});
		const source = createRootSource({
			items: {
				owner,
				modifier,
				water: ItemSchema.parse(createSimpleItem("water")),
			},
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "initial",
					title: "Initial",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: owner.uid,
							x: 0,
							y: 0,
						},
					],
				},
			],
		});
		const compiled = yield* compileGameSourcesFx([
			{
				...source,
				value: {
					...source.value,
					ruleSets: [
						...(source.value.ruleSets ?? []),
						{
							uid: "ruleset:blocked",
							title: "Blocker nearby",
							rules: [
								{
									type: "exists",
									not: false,
									hintTrue: "Remove the blocker.",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "modifier",
										},
									},
								},
							],
						},
					],
					conditions: [
						...(source.value.conditions ?? []),
						{
							uid: "condition:blocked",
							title: "Blocker nearby",
							ruleSets: [
								{
									ruleSetUid: "ruleset:blocked",
									not: false,
								},
							],
						},
					],
					influences: [
						{
							uid: "influence:bounded",
							title: "Conditional duration",
							conditionUid: "condition:blocked",
							modifier: {
								type: "duration-multiplier",
								multiplier:
									mode === "nonfinite-duration"
										? Number.MAX_VALUE
										: Number.MAX_SAFE_INTEGER,
							},
						},
					],
				},
			},
		]);
		return yield* assertGameConfigValidFx(compiled);
	},
);
