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

it("admits catalogue Counters for broad interaction participants and rejects unknown identities before publication", async () => {
	const counter = {
		uid: "charge",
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
			groups: [
				{
					uid: "targets",
					title: "targets",
				},
			],
			counters: [
				{
					uid: "charge",
					title: "Charge",
				},
				{
					uid: "unbound",
					title: "Unbound",
				},
			],
			items: {
				owner,
				target,
			},
		});
		const explicit = await Effect.runPromise(compileGameSourceFx(source));
		expect(explicit.diagnostics).toEqual([]);
		const unknown = await Effect.runPromise(
			compileGameSourceFx({
				...source,
				value: {
					...source.value,
					counters: [
						{
							uid: "unbound",
							title: "Unbound",
						},
					],
				},
			}),
		);
		expect(
			unknown.diagnostics.some(
				(diagnostic) =>
					diagnostic.code === "config:missing-reference" &&
					diagnostic.referenceId === "charge",
			),
		).toBe(true);
		for (const selector of [
			{
				type: "group",
				groupUid: "targets",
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
				groups: [
					{
						uid: "targets",
						title: "targets",
					},
				],
			} satisfies GameConfigSchema.Type;
			const compiled = await Effect.runPromise(
				compileGameSourceFx({
					...source,
					value,
				}),
			);
			expect(compiled.diagnostics).toEqual([]);
			const references = validateConfigReferencesFn({
				config: prepareGameConfigFn(value),
				provenance: prepareGameSourceProvenanceFn({
					items: {},
				}),
			});
			expect(references).toEqual([]);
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
				groups: [
					{
						uid: "targets",
						title: "targets",
					},
				],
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
