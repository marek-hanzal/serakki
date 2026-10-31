import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { owner, outboundFn, runtimeFn } from "./advanceDeliveriesRuntimeFx.test/fixtures";

it("finishes accepted deliveries into the exact sleeping cohort after its top crosses rooms, without starting work", () => {
	const remote = readSpaceInstanceIdFn({
		spaceUid: "remote",
	});
	const base = runtimeFn([
		{
			...owner,
			location: {
				scope: "stack",
				ownerItemId: "top",
			},
		},
		{
			id: "top",
			revision: "top",
			item: inputRuntimeTestConfig.items.stone!,
			location: {
				...sourceLocation(4),
				space: remote,
			},
		},
		{
			id: "stored",
			revision: "stored",
			item: inputRuntimeTestConfig.items.water!,
			location: {
				scope: "input",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			},
		},
		outboundFn("first", 1),
		outboundFn("second", 2),
		{
			id: "unselected",
			revision: "unselected",
			item: inputRuntimeTestConfig.items.water!,
			location: {
				...sourceLocation(3),
				space: remote,
			},
		},
	]);
	const runtime = {
		...base,
		spaceUidByInstance: {
			...base.spaceUidByInstance,
			[remote]: "remote",
		},
		jobQueue: [
			{
				id: "request",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				materialSelected: true,
			},
		],
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* readRuntimeFx();
			expect(
				yield* reconcileOutboundDeliveriesRuntimeFx({
					runtime: initial,
				}),
			).toBe(initial);
			yield* runTickRuntimeByFx({
				elapsedMs: 300,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config: inputRuntimeTestConfig,
				state: fromRuntimeFn({
					runtime,
				}),
			}),
		),
	);

	expect(result.jobs).toEqual([]);
	expect(result.jobQueue).toEqual(runtime.jobQueue);
	for (const id of [
		"stored",
		"first",
		"second",
	])
		expect(result.items.find((item) => item.id === id)?.location).toEqual({
			scope: "input",
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			inputIndex: 0,
		});
	expect(result.items.find((item) => item.id === "unselected")?.location).toEqual({
		...sourceLocation(3),
		space: remote,
	});
	expect(result.items.find((item) => item.id === "top")?.location).toEqual({
		...sourceLocation(4),
		space: remote,
	});
});

it("keeps a selected material cohort short after sleeping spoilage instead of acquiring fresh sources on restore", () => {
	const config = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			water: {
				...constantConditions,
				...inputRuntimeTestConfig.items.water,
				lines: [
					...inputRuntimeTestConfig.items.water!.lines,
					createLine({
						uid: "remove",
						outcome: [
							{
								weight: 1,
								...constantOutcomeConditions,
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
					durationMs: 600,
					lines: [
						{
							lineUid: "remove",
							weight: 1,
						},
					],
				},
			},
		},
	});
	const runtime = {
		...runtimeFn([
			{
				...owner,
				location: {
					scope: "stack",
					ownerItemId: "top",
				},
			},
			{
				id: "top",
				revision: "top",
				item: config.items.stone!,
				location: sourceLocation(4),
			},
			{
				id: "older",
				revision: "older",
				item: config.items.water!,
				schedule: {
					remainingDurationMs: 100,
				},
				location: {
					scope: "input",
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:workshop:build",
					}),
					inputIndex: 0,
				},
			},
			...[
				outboundFn("first", 1),
				outboundFn("second", 2),
			].map((item) => ({
				...item,
				item: config.items.water!,
				schedule: {
					remainingDurationMs: 600,
				},
			})),
			{
				id: "unselected",
				revision: "unselected",
				item: config.items.water!,
				schedule: {
					remainingDurationMs: 600,
				},
				location: sourceLocation(3),
			},
		]),
		jobQueue: [
			{
				id: "request",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				materialSelected: true,
			},
		],
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* runTickRuntimeByFx({
				elapsedMs: 300,
			});
			const sleeping = yield* readRuntimeFx();
			const stack = yield* ItemStackFx;
			yield* modifyRuntimeFx((current) =>
				Effect.gen(function* () {
					const restored = yield* stack.applyFx({
						type: "restore",
						ownerItemId: "top",
						runtime: current,
					});
					return [
						undefined,
						restored.runtime,
						restored.facts,
					] as const;
				}),
			);
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return {
				sleeping,
				restored: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state: fromRuntimeFn({
					runtime,
				}),
			}),
		),
	);

	for (const current of [
		result.sleeping,
		result.restored,
	]) {
		expect(current.jobs).toEqual([]);
		expect(current.jobQueue).toEqual(runtime.jobQueue);
		expect(current.items.some((item) => item.id === "older")).toBe(false);
		for (const id of [
			"first",
			"second",
		])
			expect(current.items.find((item) => item.id === id)?.location).toEqual({
				scope: "input",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			});
		expect(current.items.find((item) => item.id === "unselected")?.location).toEqual(
			sourceLocation(3),
		);
	}
	expect(result.restored.items.find((item) => item.id === owner.id)?.location).toEqual(
		sourceLocation(4),
	);
});
