import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { runBoardCommandBatchFx } from "~/studio-board/fx/runBoardCommandBatchFx";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

const configFn = () => {
	const base = createJobTestConfig();
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			water: {
				...base.items.water,
				trigger: "default-production",
				counters: [
					{
						uid: "charge",
						title: "Charge",
						min: 0,
						max: 10,
						initial: 0,
					},
				],
				lines: [
					{
						...constantLineConditions,
						uid: "make",
						title: "Make",
						input: [],
					},
					{
						...constantLineConditions,
						uid: "charge",
						title: "Charge",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													...constantOutcomeConditions,
													type: "counter",
													target: {
														type: "self",
													},
													counterUid: "charge",
													operation: "add",
													amount: 1,
												},
											],
										},
									],
								},
							],
						},
					},
				],
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: "make",
							lineUid: "make",
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				interval: {
					intervalMs: 100,
					lines: [
						{
							lineUid: "charge",
							weight: 1,
						},
					],
				},
			},
		},
	});
};

it("keeps captured UI identity valid across Counter commits while exact tool tokens reject and Studio pins both move participants", async () => {
	const scope = Effect.runSync(Scope.make());
	let closeBoardFn: (() => void) | undefined;
	let watch: GameWorkerClient.DetailWatch | undefined;
	try {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		const config = configFn();
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					contentKey: "semantic-item-identity",
					config,
					initial: {
						kind: "new",
						simpleMode: false,
					},
					simulation: {
						mode: "manual",
						speedUpMultiplier: 25,
						enableCheats: true,
					},
					persistence: {
						kind: "none",
					},
				},
				createWorkerFn: transport.createWorkerFn,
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
					itemUid: "water",
					exactLocation: {
						scope: "board",
						space: board.space,
						position: {
							x,
							y: 0,
						},
					},
				},
			});
		const click = await spawnFn(0);
		const source = await spawnFn(1);
		const target = await spawnFn(2);
		const removable = await spawnFn(3);
		const semanticFn = ({
			itemId,
			itemUid,
			location,
		}: typeof source): GameWorkerProtocolSchema.BoardItem => ({
			itemId,
			itemUid,
			location,
		});
		watch = client.observeDetailFn({
			kind: "instance",
			itemId: source.itemId,
		});
		expect((await watch.ready).counters[0].value).toBe(0);
		await client.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(client.getViewFn().view.detail?.counters[0].value).toBe(1);
		const current = await client.requestFn({
			op: "studio.instances",
			payload: {},
		});
		const liveSource = current.value.instances.find(({ itemId }) => itemId === source.itemId);
		if (liveSource?.location.scope !== "board")
			throw new Error("Missing source after Counter update.");
		expect(liveSource.revision).not.toBe(source.revision);
		const exactTarget = {
			kind: "slot" as const,
			location: target.location,
			occupant: {
				itemId: target.itemId,
				revision: target.revision,
			},
		};
		expect(
			await client.requestFn({
				op: "interaction.execute",
				payload: {
					kind: "exact",
					source: {
						itemId: source.itemId,
						revision: source.revision,
						location: source.location,
					},
					target: exactTarget,
				},
			}),
		).toMatchObject({
			kind: "reject",
			reason: "stale-source",
		});
		expect(
			await client.requestFn({
				op: "interaction.execute",
				payload: {
					kind: "exact",
					source: {
						itemId: liveSource.itemId,
						revision: liveSource.revision,
						location: liveSource.location,
					},
					target: exactTarget,
				},
			}),
		).toMatchObject({
			kind: "reject",
			reason: "stale-target",
		});
		await expect(
			client.requestFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "tool",
					},
					item: {
						itemId: removable.itemId,
						revision: removable.revision,
					},
				},
			}),
		).rejects.toMatchObject({
			code: "stale-reference",
		});
		expect(
			await client.requestFn({
				op: "item.activate",
				payload: {
					origin: {
						kind: "board",
						boardEpoch: board.boardEpoch,
					},
					item: semanticFn(click),
					intent: "primary",
				},
			}),
		).toBe("accepted");
		expect(
			await client.requestFn({
				op: "interaction.start",
				payload: {
					interactionId: 1,
					origin: {
						kind: "board",
						boardEpoch: board.boardEpoch,
					},
					source: semanticFn(source),
				},
			}),
		).toEqual({
			accepted: true,
		});
		await client.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(client.getViewFn().view.detail?.counters[0].value).toBe(2);
		const dropTarget: GameWorkerProtocolSchema.InteractionDestination = {
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.itemId,
				itemUid: target.itemUid,
			},
		};
		client.setInteractionTargetFn({
			interactionId: 1,
			targetRevision: 1,
			target: dropTarget,
		});
		await vi.waitFor(() =>
			expect(client.getViewFn().view.interaction).toMatchObject({
				state: "active",
				preview: {
					kind: "swap",
				},
			}),
		);
		expect(
			await client.requestFn({
				op: "interaction.execute",
				payload: {
					kind: "active",
					interactionId: 1,
					target: dropTarget,
				},
			}),
		).toMatchObject({
			kind: "swap",
		});
		await expect(
			client.requestFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "board",
						boardEpoch: board.boardEpoch + 1,
					},
					item: semanticFn(removable),
				},
			}),
		).rejects.toMatchObject({
			code: "retired-view",
		});
		expect(
			await client.requestFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "board",
						boardEpoch: board.boardEpoch,
					},
					item: semanticFn(removable),
				},
			}),
		).toEqual({
			removed: true,
		});
		// Relocation invalidates the old semantic cell; it is recoverable and cannot delete the new occupant.
		await expect(
			client.requestFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "board",
						boardEpoch: board.boardEpoch,
					},
					item: semanticFn(target),
				},
			}),
		).rejects.toMatchObject({
			code: "stale-reference",
		});
		expect(client.getFatalErrorFn()).toBeNull();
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
							x: source.location.position.x,
							y: source.location.position.y,
						},
					},
				],
				readModeFn: () => "manual",
				resetSessionFx: () => Effect.die("Unexpected reset."),
				setModeFx: () => Effect.die("Unexpected mode change."),
			}),
		);
		expect(batch.steps[0]).toMatchObject({
			status: "success",
			type: "move",
			result: {
				kind: "swap",
			},
		});
		const batchOperations = worker.toWorker
			.slice(beforeBatch)
			.map((message) => GameWorkerProtocolSchema.parse(message))
			.flatMap((message) =>
				message.kind === "request"
					? [
							message.operation,
						]
					: [],
			);
		expect(batchOperations.map(({ op }) => op)).toEqual([
			"session.activate",
			"studio.instances",
			"interaction.execute",
		]);
		const moved = await client.requestFn({
			op: "studio.instances",
			payload: {
				itemIds: [
					source.itemId,
					target.itemId,
				],
			},
		});
		expect(
			moved.value.instances.find(({ itemId }) => itemId === source.itemId)?.location,
		).toEqual(source.location);
		expect(
			moved.value.instances.find(({ itemId }) => itemId === target.itemId)?.location,
		).toEqual(target.location);
		closeBoardFn();
		closeBoardFn = undefined;
		await vi.waitFor(() => expect(client.getViewFn().view.board).toBeNull());
		const destination = {
			kind: "slot" as const,
			location: {
				...source.location,
				position: {
					x: 4,
					y: 0,
				},
			},
			occupant: null,
		};
		expect(
			await client.requestFn({
				op: "interaction.execute",
				payload: {
					kind: "semantic",
					origin: {
						kind: "tool",
					},
					source: semanticFn(source),
					target: destination,
				},
			}),
		).toMatchObject({
			kind: "move",
			location: destination.location,
		});
		expect(client.getViewFn().view.interaction).toBeNull();
		const direct = await client.requestFn({
			op: "studio.instances",
			payload: {
				itemIds: [
					source.itemId,
				],
			},
		});
		expect(direct.value.instances[0]?.location).toEqual(destination.location);
	} finally {
		watch?.closeFn();
		closeBoardFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
