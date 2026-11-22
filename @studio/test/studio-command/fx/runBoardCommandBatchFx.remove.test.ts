import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { runBoardCommandBatchFx } from "~studio/studio-command/fx/runBoardCommandBatchFx";

afterEach(() => vi.unstubAllGlobals());

it("reports the engine refusal for removing an Item outside the shown Space", async () => {
	const scope = Effect.runSync(Scope.make());
	try {
		vi.stubGlobal(
			"Worker",
			(await Effect.runPromise(createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope))))
				.Worker,
		);
		const base = createJobTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				initialSpaceUids: [
					U.home,
					U.remote,
				],
			},
		});
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					config,
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
					},
					simulation: {
						mode: "manual",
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
		const snapshot = await client.requestFn({
			op: "studio.inspectState",
			payload: {
				focus: {
					kind: "world",
				},
			},
		});
		if (snapshot.value.kind !== "world") throw new Error("Missing world snapshot.");
		const world = snapshot.value.value;
		const remote = world.spaces.find(({ activeDef }) => activeDef === U.remote);
		if (remote === undefined) throw new Error("Missing remote Space.");
		const spawned = await client.requestFn({
			op: "item.spawn",
			payload: {
				itemUid: U.water,
				origin: {
					space: world.currentSpace,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		});
		await client.requestFn({
			op: "studio.showSpace",
			payload: {
				space: remote.id,
			},
		});
		const batch = await Effect.runPromise(
			runBoardCommandBatchFx({
				project: {
					projectId: "remove",
					title: "Remove",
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
						id: "remove-hidden",
						type: "remove_item",
						data: {
							itemId: spawned.itemId,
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
		expect(batch.steps).toEqual([
			{
				id: "remove-hidden",
				type: "remove_item",
				status: "failed",
				error: "The Item is not in the active Space.",
			},
		]);
		const retained = await client.requestFn({
			op: "studio.instances",
			payload: {
				itemIds: [
					spawned.itemId,
				],
			},
		});
		expect(retained.value.instances).toHaveLength(1);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
