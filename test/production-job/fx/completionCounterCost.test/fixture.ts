import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const locationFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

export const createCounterCompletionConfigFn = () => {
	const base = createJobTestConfig(100);
	return GameConfigSchema.parse({
		...base,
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
			forge: {
				...base.items.forge,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						initial: 1,
						min: 0,
						max: 5,
					},
				],
				conditions: [
					{
						uid: "start-energy",
						title: "Enough energy",
						root: {
							type: "counter",
							counterUid: "energy",
							min: 1,
						},
					},
				],
				production: {
					lines: [
						{
							uid: "work",
							title: "Work",
							available: "start-energy",
							input: [],
							runtimeMs: 100,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: "energy",
										delta: -1,
									},
									{
										type: "item",
										subject: "item",
										itemUid: "tool",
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
	});
};

export const removeBoardItemFx = Effect.fn("removeBoardItemFx")(function* (itemId: string) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = runtime.items.find(({ id }) => id === itemId);
			if (item === undefined || item.location.scope !== "board")
				throw new Error("Expected live fixture Item.");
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
