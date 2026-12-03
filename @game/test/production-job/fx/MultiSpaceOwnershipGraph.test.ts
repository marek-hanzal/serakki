import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { JobTestUids as U, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const M = {
	permit: 201,
	ingot: 202,
	enabled: 5105,
} as const;

const createConfig = () => {
	const config = outputJobConfigFn({
		items: [
			{
				uid: M.permit,
			},
			{
				uid: M.ingot,
			},
		],
		line: {
			input: [
				{
					type: "materials",
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: U.water,
						},
					},
					quantity: 3,
				},
			],
			runWhile: M.enabled,
			outcome: {
				type: "sequence",
				outcome: [
					{
						subject: "item",
						type: "item",
						itemUid: M.ingot,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		},
	});
	config.items[U.forge].conditions.push({
		uid: M.enabled,
		title: "Permit nearby",
		root: {
			type: "range",
			min: 1,
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: M.permit,
				},
			},
			not: false,
		},
	});
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Travel work fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: 6,
			},
			(_, index) => ({
				itemUid: U.water,
				x: 1 + (index % 3),
				y: Math.floor(index / 3),
			}),
		),
		{
			itemUid: U.tool,
			x: 4,
			y: 1,
		},
		{
			itemUid: U.tool,
			x: 0,
			y: 1,
		},
		{
			itemUid: M.permit,
			x: 4,
			y: 0,
		},
	];
	return prepareGameConfigFn(
		withTestSpaceEntrancesFn(config, [
			U.remote,
		]),
	);
};

it.effect(
	"pauses travelled work while its dependency stays behind, then resumes and places output only in the destination",
	() =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: createConfig(),
			});
			const initial = engine.readCheckpointFn();
			const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
			const remote = initial.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
			)?.id;
			if (owner === undefined || remote === undefined)
				throw new Error("Travel work fixture lost its owners.");
			engine.resultFn(engine.startLineFn(owner.id, U.line));
			engine.resultFn(engine.advanceFn(4));
			engine.resultFn(
				engine.commandFn({
					op: "item.relocate",
					payload: {
						itemId: owner.id,
						location: {
							space: remote,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				}),
			);
			engine.resultFn(
				engine.commandFn({
					op: "space.select",
					payload: {
						space: remote,
					},
				}),
			);
			engine.resultFn(engine.advanceFn(6));
			expect(engine.readCheckpointFn().state.jobs).toMatchObject([
				{
					remainingMs: 600,
				},
			]);
			engine.spawnFn(M.permit, 4, 1, remote);
			engine.resultFn(engine.advanceFn(6));
			const { state } = engine.readCheckpointFn();
			expect(state.jobs).toEqual([]);
			expect(
				state.items.some(
					({ itemUid, location }) => itemUid === M.ingot && location.space === remote,
				),
			).toBe(true);
			expect(
				state.items.some(
					({ itemUid, location }) => itemUid === M.ingot && location.space !== remote,
				),
			).toBe(false);
			expect(
				state.items.some(
					({ itemUid, location }) => itemUid === U.tool && location.space === remote,
				),
			).toBe(false);
		}),
);
