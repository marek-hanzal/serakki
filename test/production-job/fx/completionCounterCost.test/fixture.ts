import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const CounterCompletionTestUids = {
	energy: 201,
	startEnergy: 202,
	work: 203,
} as const;
const C = CounterCompletionTestUids;
export const locationFn = (x: number, space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x,
		y: 0,
	},
});

export const createCounterCompletionConfigFn = () => {
	const base = createJobTestConfig(100);
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: C.energy,
				title: "Energy",
			},
		],
		meta: {
			...base.meta,
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 1,
		})),
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],
				counters: [
					{
						uid: C.energy,
						initial: 1,
						min: 0,
						max: 5,
					},
				],
				conditions: [
					{
						uid: C.startEnergy,
						title: "Enough energy",
						root: {
							type: "counter",
							counterUid: C.energy,
							min: 1,
						},
					},
				],
				production: {
					lines: [
						{
							uid: C.work,
							title: "Work",
							available: C.startEnergy,
							input: [],
							runtimeMs: 100,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: C.energy,
										delta: -1,
									},
									{
										type: "item",
										subject: "item",
										itemUid: U.tool,
										placement: "drop",
										quantity: {
											min: 1,
											max: 1,
										},
									},
								],
							},
						},
					],
				},
			},
		},
		groups: [],
	});
};

export const removeBoardItemFx = Effect.fn("removeBoardItemFx")(function* (
	itemId: RuntimeIdSchema.Type,
) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = runtime.items.find(({ id }) => id === itemId);
			if (item === undefined) throw new Error("Expected live fixture Item.");
			const removed = yield* forceRemoveRuntimeItemFx({
				item,
				origin: item.location,
				runtime,
			});
			return [
				undefined,
				removed.runtime,
				removed.facts,
			] as const;
		}),
	);
});
