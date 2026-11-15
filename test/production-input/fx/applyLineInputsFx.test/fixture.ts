import { Effect } from "effect";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";

export const ConsumeTestUids = {
	waterIdle: 611,
} as const;
export const createConsumeFixtureFx = Effect.fn("createConsumeFixtureFx")(function* () {
	const sourceConfig = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			[U.water]: {
				...inputRuntimeTestConfig.items[U.water],
				production: {
					lines: [
						{
							uid: ConsumeTestUids.waterIdle,
							title: "Idle",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
		},
	});
	const config = prepareGameConfigFn(sourceConfig);
	const allocator = yield* makeRuntimeIdAllocatorFx();
	const space = yield* allocator.issue;
	const itemFx = (itemUid: number, x: number) =>
		Effect.gen(function* () {
			return {
				id: yield* allocator.issue,
				item: sourceConfig.items[itemUid]!,
				location: sourceLocation(x, space),
				revision: yield* allocator.issue,
			};
		});
	const owner = yield* itemFx(U.workshop, 0);
	const materials = yield* Effect.forEach(
		[
			1,
			2,
			3,
		],
		(x) => itemFx(U.water, x),
	);
	const unrelated = yield* itemFx(U.stone, 4);
	const inputRuntime = {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		entrySeen: false,
		time: 720,
		currentSpace: space,
		spaces: [
			{
				id: space,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		items: [
			owner,
			...materials,
			unrelated,
		],
		jobs: [],
	} satisfies RuntimeSchema.Type;
	// Start owns this provisional issued Job before the payment draft is published.
	const job = {
		id: yield* allocator.issue,
		ownerItemId: owner.id,
		productionUid: U.build,
		durationMs: 1000,
		remainingMs: 1000,
	};
	const plan = {
		item: [
			materials[2]!,
			materials[0]!,
			materials[1]!,
		].map(({ id }) => ({
			itemId: id,
		})),
	} satisfies InputRun.Plan;
	return {
		config,
		allocator,
		inputRuntime,
		runtime: {
			...inputRuntime,
			jobs: [
				job,
			],
		},
		owner,
		materials,
		unrelated,
		job,
		plan,
	};
});
