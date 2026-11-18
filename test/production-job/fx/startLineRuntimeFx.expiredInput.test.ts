import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
const Uids = {
	phase: 901,
} as const;
const Ids = {
	space: 1,
	owner: 1001,
	stale: 1002,
	usable: 1003,
	ownerRevision: 3001,
	staleRevision: 3002,
	usableRevision: 3003,
} as const;

it("consumes Board material with saved interval receipts without replaying its Outcomes", async () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[JobTestUids.forge]: {
				...base.items[JobTestUids.forge],
				production: {
					...base.items[JobTestUids.forge].production!,
					lines: [
						{
							...base.items[JobTestUids.forge].production!.lines[0],
							runWhile: undefined,
							runtimeMs: 200,
							input: [
								{
									type: "materials",
									quantity: 2,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: JobTestUids.water,
										},
									},
								},
							],
						},
					],
				},
			},
			[JobTestUids.water]: {
				...base.items[JobTestUids.water],
				interval: [
					{
						uid: Uids.phase,
						type: "sequence",
						intervalMs: 10000,
						outcome: [
							{
								type: "remove",
							},
						],
					},
				],
			},
		},
	});
	const space = Ids.space;
	const state = StateSchema.parse({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: space,
		spaces: [
			{
				id: space,
				ownerId: 0,
				creatingDef: JobTestUids.home,
				activeDef: JobTestUids.home,
			},
		],
		jobs: [],
		items: [
			{
				id: Ids.owner,
				revision: Ids.ownerRevision,
				itemUid: JobTestUids.forge,
				location: {
					space,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
			...[
				{
					id: Ids.stale,
					revision: Ids.staleRevision,
					remainingMs: 5000,
				},
				{
					id: Ids.usable,
					revision: Ids.usableRevision,
					remainingMs: 10000,
				},
			].map(({ id, revision, remainingMs }, index) => ({
				id,
				revision,
				itemUid: JobTestUids.water,
				schedule: {
					[Uids.phase]: {
						remainingMs,
					},
				},
				location: {
					space,
					position: {
						x: index + 1,
						y: 0,
					},
				},
			})),
		],
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint: {
							sequence: 0,
							identityCursor: Ids.usableRevision,
							random: [
								1,
								2,
								3,
								4,
							],
							state,
						},
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: Ids.owner,
							productionUid: JobTestUids.line,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const started = engine.readCheckpointFn();
				expect(started.state.jobs).toHaveLength(1);
				expect(started.state.items.map(({ id }) => id)).toEqual([
					Ids.owner,
				]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(engine.readCheckpointFn().state.items).toEqual(started.state.items);
			}),
		),
	);
});
