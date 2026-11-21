import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { validatePreparedGameConfigFx } from "~studio/game-config-validation/fx/validatePreparedGameConfigFx";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createRootSource,
	createSimpleItem,
	prepareRootSource,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";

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

/** The complete semantic admission, including the native start, on one parsed authored snapshot. */
const admit = (value: unknown) =>
	Effect.runPromise(
		validatePreparedGameConfigFx(
			prepareRootSource({
				path: "/game/project.json",
				value: GameConfigSchema.parse(value),
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);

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
	const groups = [
		{
			uid: Uids.targets,
			title: "Targets",
		},
	];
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
		const { value } = createRootSource({
			groups,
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
			// Both participants start on the Board, so the admitted config has no Item warnings either.
			spaces: [
				{
					atmosphereUid: ValidationTestUids.defaultAtmosphere,
					mask: [],
					uid: ValidationTestUids.initialSpace,
					title: "Initial",
					width: 3,
					height: 3,
					board: [
						{
							x: 0,
							y: 0,
							itemUid: Uids.owner,
						},
						{
							x: 1,
							y: 0,
							itemUid: Uids.target,
						},
					],
				},
			],
		});
		expect(await admit(value)).toEqual([]);
		expect(
			await admit({
				...value,
				counters: [
					{
						uid: Uids.unbound,
						title: "Unbound",
					},
				],
			}),
		).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				referenceId: Uids.charge,
			}),
		);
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
			expect(
				await admit({
					...value,
					items: {
						[Uids.owner]: {
							...owner,
							interactions: [
								interaction,
							],
						},
						[Uids.target]: target,
					},
				}),
			).toEqual([]);
			expect(
				await admit({
					...value,
					items: {
						[Uids.owner]: {
							...owner,
							interactions: [
								{
									...interaction,
									[other]: {
										type: "sequence",
										outcome: [],
									},
								},
							],
						},
						[Uids.target]: target,
					},
				}),
			).toEqual([]);
		}
	}
});
