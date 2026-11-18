import { z } from "zod";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it("does not announce new work during a Space-reset completion", async () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge]!;
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				atmosphereUid: U.atmosphere,
				uid: 201,
				title: "Empty",
				width: 5,
				height: 2,
				board: [],
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						...forge.production!.lines[0],
						input: [],
						runWhile: undefined,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "space-reset",
													spaceUid: 201,
												},
											],
										},
									],
								},
							],
						},
						uid: production.uid,
					})),
				},
			},
		},
	});

	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Reset fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.forge,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const initial = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					initial.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = initial
					.readCheckpointFn()
					.state.items.find(({ location }) => location.position.x === 1);
				if (owner === undefined) throw new Error("Reset fixture lost its paid owner.");
				expect(
					initial.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				const paid = initial.readCheckpointFn();
				const job = paid.state.jobs[0];
				if (job === undefined) throw new Error("Reset fixture has no paid Job.");
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: {
							...paid,
							state: {
								...paid.state,
								jobs: [
									{
										...job,
										remainingMs: 0,
									},
								],
							},
						},
					},
				});
				const reply = restored.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const final = restored.readCheckpointFn();
				expect(final.state.items).toEqual([]);
				expect(final.state.jobs).toEqual([]);
				expect(reply.events).toContainEqual(
					expect.objectContaining({
						type: "space:reset",
					}),
				);
				expect(reply.events).toContainEqual(
					expect.objectContaining({
						type: "job:completed",
						jobId: job.id,
					}),
				);
				expect(eventTagsFn(reply.events).some(({ type }) => type === "job:started")).toBe(
					false,
				);
				expect(paid.state.items).toHaveLength(2);
				expect(paid.state.jobs).toEqual([
					job,
				]);
			}),
		),
	);
});

function eventTagsFn(events: readonly unknown[]) {
	return z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
}
