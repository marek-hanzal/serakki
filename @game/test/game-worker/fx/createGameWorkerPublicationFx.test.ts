// long-file: 415 lines; two publication-credit scenarios, each needing its complete frame and ACK sequence.
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createGameWorkerPublicationFx } from "~/game-worker/fx/createGameWorkerPublicationFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/engine-worker/support/createSessionFixtureFx";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;
describe("Worker publication credit", () => {
	it("publishes the exact restarted front and committed progress through cloned frames", async () => {
		const config = createSessionConfigFn();
		const producer = config.items[1];
		if (producer === undefined || producer.production === undefined)
			throw new Error("Missing producer.");
		const line = producer.production.lines[0];
		if (line === undefined) throw new Error("Missing line.");
		config.atmospheres.push(
			{
				...config.atmospheres[0]!,
				uid: 32,
			},
			{
				...config.atmospheres[0]!,
				uid: 33,
			},
		);
		producer.production.lines = [
			[
				30,
				32,
			],
			[
				31,
				33,
			],
			[
				34,
				32,
			],
		].map(([uid, atmosphereUid]) => ({
			...line,
			uid,
			runtimeMs: 0,
			outcome: {
				type: "sequence",
				outcome: [
					{
						type: "atmosphere",
						atmosphereUid,
						durationMs: 60_000,
					},
					...(uid === 31
						? [
								{
									type: "atmosphere" as const,
									atmosphereUid: 32,
									durationMs: 60_000,
								},
							]
						: []),
				],
			},
		}));
		const scope = Effect.runSync(Scope.make());
		const fixture = await Effect.runPromise(
			createSessionFixtureFx({
				open: createSessionOpenFn(config),
			}).pipe(Scope.provide(scope)),
		);
		const { execution, commandFx } = fixture;
		const initial = await Effect.runPromise(fixture.inspectFx);
		const owner = initial.state.items[0];
		if (owner === undefined) throw new Error("Missing producer.");
		const frontFx = (productionUid: number) =>
			commandFx({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.id,
					productionUid,
				},
			});
		const frames: GameWorkerProtocolSchema.Frame[] = [],
			failures: unknown[] = [];
		let publication:
			| Effect.Success<ReturnType<typeof createGameWorkerPublicationFx>>
			| undefined;
		const environmentFn = (frame: GameWorkerProtocolSchema.Frame | undefined) => {
			if (frame === undefined || frame.board === null || frame.board === undefined)
				throw new Error("Missing Board.");
			if (frame.mode === "snapshot") return frame.board.environment;
			const value =
				frame.board.kind === "replace"
					? frame.board.value.environment
					: frame.board.environment;
			if (value === undefined) throw new Error("Missing environment.");
			return value;
		};
		try {
			await Effect.runPromise(frontFx(30));
			await Effect.runPromise(
				commandFx({
					op: "simulation.advance",
					payload: {
						steps: 5,
					},
				}),
			);
			publication = await Effect.runPromise(
				createGameWorkerPublicationFx({
					execution,
					readSessionFn: (facts) => ({
						...facts,
						statusRevision: 0,
						lifecycle: "active",
						playback: {
							revision: 0,
							mode: "manual",
							paused: true,
							running: false,
							speedMultiplier: 1,
						},
						persistence: {
							enabled: false,
							dirty: false,
							writePending: false,
							durableThroughSequence: null,
						},
					}),
					followFn: () => undefined,
					postFrameFn: (frame) => frames.push(structuredClone(frame)),
					failFn: (cause) => {
						failures.push(cause);
					},
				}).pipe(Scope.provide(scope)),
			);
			publication.setSelectionFn({
				viewRevision: 1,
				boardObservationRevision: 1,
				detail: null,
			});
			await vi.waitFor(() => expect(frames).toHaveLength(1));
			const first = environmentFn(frames[0]);
			expect(first).toMatchObject({
				atmosphereUid: 32,
				transition: {
					fromAtmosphereUid: 20,
					durationMs: 60_000,
					elapsedMs: 11_250,
				},
			});
			await Effect.runPromise(frontFx(31));
			await Effect.runPromise(
				commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				}),
			);
			expect(frames).toHaveLength(1);
			publication.acknowledgeFn(frames[0].publicationId);
			await vi.waitFor(() => expect(frames).toHaveLength(2));
			const restarted = environmentFn(frames[1]);
			expect(restarted.atmosphereUid).toBe(first.atmosphereUid);
			expect(restarted.transition).toEqual({
				fromAtmosphereUid: 33,
				durationMs: 60_000,
				elapsedMs: 2_250,
			});
			publication.acknowledgeFn(frames[1].publicationId);
			await Effect.runPromise(
				commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				}),
			);
			await vi.waitFor(() => expect(frames).toHaveLength(3));
			const advanced = environmentFn(frames[2]);
			expect(advanced.transition).toEqual({
				fromAtmosphereUid: 33,
				durationMs: 60_000,
				elapsedMs: 4_500,
			});
			publication.acknowledgeFn(frames[2].publicationId);
			const unchanged = execution.readSnapshotFn().sequence;
			const previousEpoch = execution.readSnapshotFn().boardEpoch;
			publication.dirtyFn();
			await vi.waitFor(() => expect(frames).toHaveLength(4));
			expect(frames[3].throughSequence).toBe(unchanged);
			expect(frames[3].board).toBeUndefined();
			publication.acknowledgeFn(frames[3].publicationId);
			await Effect.runPromise(
				commandFx({
					op: "studio.resetSpace",
					payload: {
						space: initial.state.currentSpace,
						spaceUid: 10,
					},
				}),
			);
			await vi.waitFor(() => expect(frames).toHaveLength(5));
			expect(frames[4].throughSequence).toBeGreaterThan(unchanged);
			expect(frames[4].board).toMatchObject({
				kind: "replace",
				value: {
					boardEpoch: previousEpoch + 1,
					navigationNotice: {
						reason: "rebuilt",
					},
				},
			});
			expect(failures).toEqual([]);
		} finally {
			publication?.stopFn();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("coalesces simulation, preserves terminal Detail, and resync retires a bad frame without accepting its late ACK", async () => {
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoAck: false,
			}),
		);
		const acknowledgeFn = (id: number) =>
			fixture.receiveFn({
				...fixture.header,
				kind: "view-ack",
				publicationId: id,
			});
		const nextViewFn = (id: number) =>
			fixture.waitFn(
				(message): message is View =>
					message.kind === "view" && message.frame.publicationId > id,
			);
		try {
			await fixture.openFn();
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const first = await nextViewFn(0);
			const spawned = await fixture.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
				},
			});
			if (spawned.op !== "cheat.spawnItem") throw new Error("Unexpected spawn reply.");
			await fixture.requestFn({
				op: "view.set",
				payload: {
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: spawned.value.itemId,
						},
					},
				},
			});
			acknowledgeFn(first.frame.publicationId);
			const selected = await nextViewFn(first.frame.publicationId);
			expect(selected.frame).toMatchObject({
				viewRevision: 1,
				detail: {
					target: {
						kind: "live",
						itemId: spawned.value.itemId,
					},
				},
			});
			const advancedId = fixture.sendFn({
				op: "simulation.advance",
				payload: {
					steps: 6000,
				},
			});
			const advanced = await fixture.replyFn(advancedId);
			expect(advanced.outcome).toMatchObject({
				kind: "ok",
				result: {
					value: {
						steps: 6000,
						simulatedMs: 600000,
					},
				},
			});
			await fixture.requestFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "tool",
					},
					item: {
						itemId: spawned.value.itemId,
						revision: spawned.value.revision,
					},
				},
			});
			await fixture.requestFn({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: true,
				},
			});
			const read = await fixture.requestFn({
				op: "studio.instances",
				payload: {
					itemIds: [
						spawned.value.itemId,
					],
				},
			});
			expect(read).toMatchObject({
				op: "studio.instances",
				value: {
					value: {
						missingItemIds: [
							spawned.value.itemId,
						],
					},
				},
			});
			expect(fixture.messages.filter((message) => message.kind === "view")).toHaveLength(2);
			acknowledgeFn(selected.frame.publicationId);
			const terminal = await nextViewFn(selected.frame.publicationId);
			expect(terminal.frame).toMatchObject({
				mode: "update",
				basePublicationId: selected.frame.publicationId,
				simulationStep: 6000,
				detail: {
					target: {
						kind: "removed",
						itemId: spawned.value.itemId,
					},
				},
			});
			expect(terminal.frame.throughSequence).toBeGreaterThanOrEqual(
				advanced.settledThroughSequence,
			);
			fixture.receiveFn({
				...fixture.header,
				kind: "view-resync",
				failedPublicationId: terminal.frame.publicationId,
			});
			acknowledgeFn(selected.frame.publicationId);
			const resynced = await nextViewFn(terminal.frame.publicationId);
			expect(resynced.frame).toMatchObject({
				mode: "snapshot",
				presentation: "reset",
				simulationStep: 6000,
				hints: [],
				detail: {
					target: {
						kind: "removed",
						itemId: spawned.value.itemId,
					},
				},
			});
			acknowledgeFn(terminal.frame.publicationId);
			await fixture.requestFn({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: false,
				},
			});
			await fixture.requestFn({
				op: "board.read",
				payload: {},
			});
			expect(fixture.messages.filter((message) => message.kind === "view")).toHaveLength(4);
			acknowledgeFn(resynced.frame.publicationId);
			const final = await nextViewFn(resynced.frame.publicationId);
			expect(final.frame).toMatchObject({
				mode: "update",
				basePublicationId: resynced.frame.publicationId,
				session: {
					cheats: {
						speedUpGameplay: false,
					},
				},
			});
			const times = fixture.messages.flatMap((message, index) =>
				message.kind === "view"
					? [
							fixture.sentAt[index],
						]
					: [],
			);
			for (let index = 1; index < times.length; index += 1)
				expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(32);
		} finally {
			await fixture.disposeFn();
		}
	});
});
