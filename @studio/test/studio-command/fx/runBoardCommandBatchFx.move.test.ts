import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { runBoardCommandBatchFx } from "~studio/studio-command/fx/runBoardCommandBatchFx";

afterEach(() => vi.unstubAllGlobals());

const chargeUid = 1101;

/** Every step commits a Counter change, so each spawn receipt revision is stale one step later. */
const configFn = () => {
	const base = createJobTestConfig();
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: chargeUid,
				title: "Charge",
			},
		],
		items: {
			...base.items,
			[U.water]: {
				...base.items[U.water],
				counters: [
					{
						uid: chargeUid,
						min: 0,
						max: 10,
						initial: 0,
					},
				],
				interval: [
					{
						uid: 1103,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: chargeUid,
								delta: 1,
							},
						],
					},
				],
			},
		},
	});
};

it("pins both move participants from one current exact read after Counter commits", async () => {
	const scope = Effect.runSync(Scope.make());
	let closeBoardFn: (() => void) | undefined;
	try {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
		const config = configFn();
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					config: compileGameConfigFn(config),
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
						cheats: true,
					},
					simulation: {
						mode: "manual",
						speedUpMultiplier: 25,
					},
					persistence: {
						kind: "none",
					},
				},
			}).pipe(Scope.provide(scope)),
		);
		await client.requestFn({
			op: "session.activate",
			payload: {},
		});
		closeBoardFn = client.observeBoardFn();
		await vi.waitFor(() => expect(client.getViewFn().view.board).not.toBeNull());
		const board = client.getViewFn().view.board;
		if (board === null) throw new Error("Missing Board.");
		const spawnFn = (x: number) =>
			client.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
					origin: {
						space: board.space,
						position: {
							x,
							y: 0,
						},
					},
				},
			});
		const source = await spawnFn(0);
		const target = await spawnFn(1);
		await client.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		const readInstancesFn = async () =>
			(
				await client.requestFn({
					op: "studio.instances",
					payload: {
						itemIds: [
							source.itemId,
							target.itemId,
						],
					},
				})
			).value.instances;
		const revised = await readInstancesFn();
		expect(revised.find(({ itemId }) => itemId === source.itemId)?.revision).not.toBe(
			source.revision,
		);
		expect(revised.find(({ itemId }) => itemId === target.itemId)?.revision).not.toBe(
			target.revision,
		);
		const worker = transport.workers[0];
		if (worker === undefined) throw new Error("Missing transport.");
		const beforeBatch = worker.toWorker.length;
		const batch = await Effect.runPromise(
			runBoardCommandBatchFx({
				project: {
					projectId: "identity",
					title: "Identity",
					version: {
						major: 1,
						minor: 0,
					},
					revision: 1,
					createdAtMs: 0,
					updatedAtMs: 0,
					config: prepareGameConfigFn(config),
					resources: [],
				},
				session: client,
				commands: [
					{
						id: "exact-move",
						type: "move",
						data: {
							itemId: source.itemId,
							space: board.space,
							x: target.location.position.x,
							y: target.location.position.y,
						},
					},
				],
				writeDiagnosticRecordFx: () => Effect.void,
				readModeFn: () => "manual",
				resetSessionFx: () => Effect.die("Unexpected reset."),
				setModeFx: () => Effect.die("Unexpected mode change."),
				captureBoardFx: () => Effect.die("Unexpected Board capture."),
				showSpaceFx: () => Effect.die("Unexpected Space navigation."),
			}),
		);
		expect(batch.steps[0]).toMatchObject({
			status: "success",
			type: "move",
			result: {
				kind: "swap",
			},
		});
		expect(
			worker.toWorker
				.slice(beforeBatch)
				.map((message) => GameWorkerProtocolSchema.parse(message))
				.flatMap((message) =>
					message.kind === "request"
						? [
								message.operation.op,
							]
						: [],
				),
		).toEqual([
			"session.activate",
			"studio.instances",
			"interaction.execute",
		]);
		const moved = await readInstancesFn();
		expect(moved.find(({ itemId }) => itemId === source.itemId)?.location).toEqual(
			target.location,
		);
		expect(moved.find(({ itemId }) => itemId === target.itemId)?.location).toEqual(
			source.location,
		);
	} finally {
		closeBoardFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
