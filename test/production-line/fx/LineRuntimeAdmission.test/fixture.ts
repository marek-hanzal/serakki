import { Effect } from "effect";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Compile the real gate before proving queue recovery cannot spend units while vetoed. */
export const createLineRuntimeAdmissionConfigFx = Effect.fn("createLineRuntimeAdmissionConfigFx")(
	function* () {
		const owner = ItemSchema.parse({
			...createSimpleItem("owner"),
			maxQueueSize: 2,
			units: {
				amount: 2,
			},
			lines: [
				{
					...createLine({
						uid: "line:bounded",
					}),
					runtimeMs: 1000,
					disable: "condition:blocked",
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
					],
				},
			],
		});
		const modifier = ItemSchema.parse({
			...createSimpleItem("modifier"),
			lifetime: {
				durationMs: 200,
			},
		});
		const source = createRootSource({
			items: {
				owner,
				modifier,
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
				},
			},
		]);
		return yield* assertGameConfigValidFx(compiled);
	},
);
