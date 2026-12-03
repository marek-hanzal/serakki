import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { Effect } from "effect";
import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

export const SpaceResetUids = {
	tree: 11,
	log: 12,
	lens: 13,
	start: 21,
	remote: 22,
	room2: 24,
	next: 26,
} as const;
const U = SpaceResetUids;
export const spaceIdFn = (
	runtime: Pick<z.infer<typeof StateSchema>, "spaces">,
	spaceUid: IdSchema.Type,
) => {
	const space = runtime.spaces.find((row) => row.ownerId === 0 && row.creatingDef === spaceUid);
	if (space === undefined) throw new Error("Expected an initialized test Board");
	return space.id;
};
export const reset = {
	type: "space-reset",
	spaceUid: U.next,
} satisfies z.infer<typeof OutcomeSchema>;
export const item = {
	subject: "item" as const,
	type: "item",
	itemUid: U.log,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "random",
} satisfies z.infer<typeof OutcomeSchema>;
const lineFn = (uid: number, outcome: z.infer<typeof OutcomeSchema>[]) => ({
	uid,
	title: `Line ${uid}`,
	runtimeMs: 0,
	input: [],
	ui: "default" as const,
	outcome: tableFn(outcome),
});
/** A tree on the start and the remote Board; the remote tree runs Line 901 with `outcomes`. */
const configFn = (outcomes: z.infer<typeof OutcomeSchema>[]) =>
	createTestConfigFn({
		items: [
			{
				uid: U.tree,
				production: {
					lines: [
						lineFn(901, outcomes),
						lineFn(902, [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: U.remote,
								},
							},
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: U.start,
								},
							},
						]),
						lineFn(903, [
							{
								...reset,
								targetSpaceUid: U.start,
							},
							{
								...reset,
								targetSpaceUid: U.room2,
							},
							item,
						]),
					],
				},
			},
			{
				uid: U.log,
			},
			{
				uid: U.lens,
			},
		],
		spaces: [
			...[
				U.start,
				U.remote,
			].map((uid) => ({
				uid,
				width: 3,
				height: 2,
				board: [
					{
						itemUid: U.tree,
						x: 1,
						y: 1,
					},
				],
			})),
			{
				uid: U.room2,
				width: 3,
				height: 2,
			},
			{
				uid: U.next,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: U.lens,
						x: 0,
						y: 0,
					},
				],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.start,
		},
	});

export const setupFx = Effect.fn(function* (
	outcomes: z.infer<typeof OutcomeSchema>[],
	named = false,
) {
	const config = configFn(outcomes);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(
			named
				? withTestSpaceEntrancesFn(config, [
						U.room2,
					])
				: config,
		),
	});
	const before = engine.readCheckpointFn();
	const remote = spaceIdFn(before.state, U.remote),
		actor = before.state.items.find(({ location }) => location.space === remote);
	if (actor === undefined) throw new Error("Space reset fixture lost its remote actor.");
	return {
		engine,
		before,
		actor,
		remote,
		runFn: (productionUid: number) => {
			engine.resultFn(engine.startLineFn(actor.id, productionUid));
			engine.resultFn(engine.advanceFn());
			return {
				state: engine.readCheckpointFn().state,
			};
		},
	};
});
