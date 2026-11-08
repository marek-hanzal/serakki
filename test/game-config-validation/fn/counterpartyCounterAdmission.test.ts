import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

it("admits own and explicit counterpart Counters but rejects each broad counterpart use before publication", async () => {
	const counter = {
		uid: "charge",
		title: "Charge",
		initial: 1,
		min: 0,
	};
	const plan = InteractionBranchSchema.parse({
		type: "roll-set",
		available: "charged",
		sets: [
			{
				type: "roll",
				weight: 1,
				available: "charged",
				roll: [
					{
						chance: 0,
						outcome: [
							{
								type: "counter",
								counterUid: "charge",
								delta: -1,
								available: "charged",
							},
						],
					},
				],
			},
		],
	});
	for (const on of [
		"apply",
		"receive",
	] as const) {
		const own = on === "apply" ? "dragged" : "receiver";
		const other = on === "apply" ? "receiver" : "dragged";
		const owner = ItemSchema.parse({
			...createSimpleItem("owner"),
			counters: [
				counter,
			],
			conditions: [
				{
					uid: "charged",
					title: "Charged",
					root: {
						type: "group",
						uid: "charge-group",
						title: "Charge",
						operator: "or",
						children: [
							{
								type: "counter",
								counterUid: "charge",
								min: 1,
							},
						],
					},
				},
				{
					uid: "dormant",
					title: "Dormant",
					root: {
						type: "counter",
						counterUid: "unbound",
						min: 1,
					},
				},
			],
			interactions: [
				{
					uid: "contact",
					on,
					selector: {
						type: "item",
						itemUid: "target",
					},
					[own]: plan,
					[other]: plan,
				},
			],
		});
		const target = ItemSchema.parse({
			...createSimpleItem("target"),
			groups: [
				"targets",
			],
			counters: [
				counter,
			],
		});
		const source = createRootSource({
			items: {
				owner,
				target,
			},
		});
		const explicit = await Effect.runPromise(compileGameSourceFx(source));
		expect(explicit.diagnostics).toEqual([]);
		for (const selector of [
			{
				type: "group",
				group: "targets",
			},
			{
				type: "any",
			},
		] as const) {
			const interaction = {
				...owner.interactions![0],
				selector,
			};
			const value = {
				...source.value,
				items: {
					owner: {
						...owner,
						interactions: [
							interaction,
						],
					},
					target,
				},
			} satisfies GameConfigSchema.Type;
			const expectedPaths = [
				[
					"available",
				],
				[
					"sets",
					0,
					"available",
				],
				[
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"available",
				],
				[
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"counterUid",
				],
			].map((path) => [
				"items",
				"owner",
				"interactions",
				0,
				other,
				...path,
			]);
			const compiled = await Effect.runPromise(
				compileGameSourceFx({
					...source,
					value,
				}),
			);
			expect(compiled.config).toBeUndefined();
			expect(compiled.diagnostics.map(({ path }) => path)).toEqual(expectedPaths);
			// Prepared authoring candidates must enforce the same rule without reparsing the schema.
			const references = validateConfigReferencesFn({
				config: prepareGameConfigFn(value),
				provenance: prepareGameSourceProvenanceFn({
					items: {},
				}),
			});
			expect(references.map(({ path }) => path)).toEqual(expectedPaths);
			const ownOnly = {
				...value,
				items: {
					...value.items,
					owner: {
						...owner,
						interactions: [
							{
								...interaction,
								[other]: {
									type: "sequence" as const,
									outcome: [],
								},
							},
						],
					},
				},
			} satisfies GameConfigSchema.Type;
			expect(GameConfigSchema.safeParse(ownOnly).success).toBe(true);
			const accepted = await Effect.runPromise(
				compileGameSourceFx({
					...source,
					value: ownOnly,
				}),
			);
			expect(accepted.diagnostics).toEqual([]);
		}
	}
});
