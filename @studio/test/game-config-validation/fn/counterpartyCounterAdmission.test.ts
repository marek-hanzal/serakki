import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameSourceProvenanceFn } from "~/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	charge: 601,
	charged: 1001,
	chargeGroup: 1002,
	dormant: 1003,
	unbound: 602,
	contact: 801,
	owner: 101,
	target: 102,
	targets: 701,
} as const;

it("admits catalogue Counters for broad interaction participants and rejects unknown identities before publication", async () => {
	const counter = {
		uid: Uids.charge,
		initial: 1,
		min: 0,
	};
	const plan = InteractionBranchSchema.parse({
		type: "roll-set",
		available: Uids.charged,
		sets: [
			{
				type: "roll",
				weight: 1,
				available: Uids.charged,
				roll: [
					{
						chance: 0,
						outcome: [
							{
								type: "counter",
								counterUid: Uids.charge,
								delta: -1,
								available: Uids.charged,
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
			...createSimpleItem({
				uid: Uids.owner,
			}),
			counters: [
				counter,
			],
			conditions: [
				{
					uid: Uids.charged,
					title: "Charged",
					root: {
						type: "group",
						uid: Uids.chargeGroup,
						title: "Charge",
						operator: "or",
						children: [
							{
								type: "counter",
								counterUid: Uids.charge,
								min: 1,
							},
						],
					},
				},
				{
					uid: Uids.dormant,
					title: "Dormant",
					root: {
						type: "counter",
						counterUid: Uids.unbound,
						min: 1,
					},
				},
			],
			interactions: [
				{
					uid: Uids.contact,
					on,
					selector: {
						type: "item",
						itemUid: Uids.target,
					},
					[own]: plan,
					[other]: plan,
				},
			],
		});
		const target = ItemSchema.parse({
			...createSimpleItem({
				uid: Uids.target,
			}),
			groups: [
				Uids.targets,
			],
			counters: [
				counter,
			],
		});
		const source = createRootSource({
			groups: [
				{
					uid: Uids.targets,
					title: "Targets",
				},
			],
			counters: [
				{
					uid: Uids.charge,
					title: "Charge",
				},
				{
					uid: Uids.unbound,
					title: "Unbound",
				},
			],
			items: {
				[Uids.owner]: owner,
				[Uids.target]: target,
			},
		});
		const explicit = await Effect.runPromise(
			compileGameSourceFx(source).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(explicit.diagnostics).toEqual([]);
		const unknown = await Effect.runPromise(
			compileGameSourceFx({
				...source,
				value: {
					...source.value,
					counters: [
						{
							uid: Uids.unbound,
							title: "Unbound",
						},
					],
				},
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(
			unknown.diagnostics.some(
				(diagnostic) =>
					diagnostic.code === "config:missing-reference" &&
					diagnostic.referenceId === Uids.charge,
			),
		).toBe(true);
		for (const selector of [
			{
				type: "group",
				groupUid: Uids.targets,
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
					[Uids.owner]: {
						...owner,
						interactions: [
							interaction,
						],
					},
					[Uids.target]: target,
				},
				groups: [
					{
						uid: Uids.targets,
						title: "Targets",
					},
				],
			} satisfies GameConfigSchema.Type;
			const compiled = await Effect.runPromise(
				compileGameSourceFx({
					...source,
					value,
				}).pipe(Effect.provide(TestEngineImageLayer)),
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
					[Uids.owner]: {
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
						uid: Uids.targets,
						title: "Targets",
					},
				],
			} satisfies GameConfigSchema.Type;
			expect(GameConfigSchema.safeParse(ownOnly).success).toBe(true);
			const accepted = await Effect.runPromise(
				compileGameSourceFx({
					...source,
					value: ownOnly,
				}).pipe(Effect.provide(TestEngineImageLayer)),
			);
			expect(accepted.diagnostics).toEqual([]);
		}
	}
});
