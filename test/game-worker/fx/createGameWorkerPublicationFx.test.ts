import { Effect, Exit, Option, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

import { createTsGameWorkerProjectionFx } from "~/game-worker/fx/createTsGameWorkerProjectionFx";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createGameWorkerPublicationFx } from "~/game-worker/fx/createGameWorkerPublicationFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { startFx } from "~/game-start/fx/startFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;
describe("Worker publication credit", () => {
	it("publishes the exact restarted front and committed progress through cloned frames", async () => {
		const authored = createJobTestConfig();
		const base = authored.atmospheres[0];
		if (base === undefined) throw new Error("Missing fixture Atmosphere.");
		const config = prepareGameConfigFn({
			...authored,
			atmospheres: [
				...authored.atmospheres,
				{
					...base,
					uid: 32,
				},
				{
					...base,
					uid: 33,
				},
			],
		});
		const session = await createTestGameSession({
			config,
			startPaused: true,
		});
		const scope = Effect.runSync(Scope.make());
		const frames: GameWorkerProtocolSchema.Frame[] = [];
		let publication:
			| Effect.Success<ReturnType<typeof createGameWorkerPublicationFx>>
			| undefined;
		const failures: unknown[] = [];
		const preparations = new Set<unknown>();
		let conditionPlans: unknown;
		let projections = 0;
		const environmentFn = (frame: GameWorkerProtocolSchema.Frame | undefined) => {
			if (frame === undefined || frame.board === null || frame.board === undefined)
				throw new Error("Missing Board publication.");
			if (frame.mode === "snapshot") return frame.board.environment;
			const environment =
				frame.board.kind === "replace"
					? frame.board.value.environment
					: frame.board.environment;
			if (environment === undefined) throw new Error("Missing changed environment.");
			return environment;
		};
		try {
			await Effect.runPromise(session.runFx(startFx()));
			const space = session.getSnapshotFn().currentSpace;
			await Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								atmosphereBySpace: {
									[space]: {
										atmosphereUid: 32,
										transition: {
											fromAtmosphereUid: base.uid,
											elapsed: 0.5,
											duration: 1,
										},
									},
								},
							},
						] as const),
					),
				),
			);
			const changed = new Set<() => void>();
			const readSessionFactsFn = (
				runtime: RuntimeSchema.Type,
			): GameWorkerExecution.SessionFacts => {
				const row = runtime.spaces.find(({ id }) => id === runtime.currentSpace);
				if (row === undefined) throw new Error("Expected initialized publication room");
				return {
					worldTime: runtime.time,
					currentSpace: runtime.currentSpace,
					currentSpaceUid: row.activeDef,
					currentPlaylistUid: null,
					entrySeen: false,
					cheats: {
						...runtime.cheats,
						enabled: false,
					},
				};
			};
			const semantic = await Effect.runPromise(
				createTsGameWorkerProjectionFx({
					session,
					config,
					readSessionFactsFn,
					readInteractionFn: () => ({
						captureViewFn: () => null,
						readViewFx: (runtime) =>
							Effect.gen(function* () {
								const plans = Option.getOrThrow(
									yield* Effect.serviceOption(ConditionPlansFx),
								);
								expect(plans.config).toBe(config);
								expect(plans.byRoot.size).toBeGreaterThan(0);
								if (projections > 0) expect(plans).toBe(conditionPlans);
								conditionPlans = plans;
								const query = Option.getOrThrow(
									yield* Effect.serviceOption(ItemQueryCandidatesFx),
								);
								expect(query.runtime).toBe(runtime);
								expect(preparations.has(query)).toBe(false);
								preparations.add(query);
								projections += 1;
								return null;
							}),
					}),
					followFn: () => undefined,
					dirtyFn: () => {
						for (const listenerFn of changed) listenerFn();
					},
				}).pipe(Scope.provide(scope)),
			);
			publication = await Effect.runPromise(
				createGameWorkerPublicationFx({
					execution: {
						readSnapshotFn: () => {
							const fatal = session.getFatalErrorFn();
							return {
								sequence: session.getTransitionSnapshotFn().sequence,
								projectionSequence: semantic.readSequenceFn(),
								session: readSessionFactsFn(session.getSnapshotFn()),
								boardEpoch: semantic.readBoardEpochFn(),
								detail: semantic.readDetailFn(),
								fatal:
									fatal === null
										? null
										: {
												source: fatal.source,
												cause: fatal.cause,
											},
							};
						},
						subscribeFn: (listenerFn) => {
							changed.add(listenerFn);
							listenerFn();
							return () => {
								changed.delete(listenerFn);
							};
						},
						readProjectionFx: semantic.readProjectionFx,
						projectionPublishedFn: semantic.projectionPublishedFn,
						setSelectionFn: semantic.setSelectionFn,
						resetProjectionFn: semantic.resetProjectionFn,
					},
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
			await vi.waitFor(() => {
				expect(failures).toEqual([]);
				expect(frames).toHaveLength(1);
			});
			const initial = environmentFn(frames[0]);
			publication.acknowledgeFn(frames[0].publicationId);
			await Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							let draft = runtime;
							for (const atmosphereUid of [
								33,
								32,
							])
								draft = yield* transitionAtmosphereRuntimeFx({
									runtime: draft,
									command: {
										space,
										atmosphereUid,
										duration: 1,
									},
								});
							return [
								undefined,
								draft,
							] as const;
						}),
					),
				),
			);
			await vi.waitFor(() => {
				expect(failures).toEqual([]);
				expect(frames).toHaveLength(2);
			});
			const retargeted = environmentFn(frames[1]);
			expect(retargeted.atmosphereUid).toBe(initial.atmosphereUid);
			expect(retargeted.transition?.fromAtmosphereUid).toBe(33);
			publication.acknowledgeFn(frames[1].publicationId);
			await Effect.runPromise(
				session.runFx(
					advanceRuntimeElapsedFx({
						elapsedMs: 100,
					}),
				),
			);
			await vi.waitFor(() => {
				expect(failures).toEqual([]);
				expect(frames).toHaveLength(3);
			});
			const advanced = environmentFn(frames[2]);
			expect(advanced.transition?.fromAtmosphereUid).toEqual(
				retargeted.transition?.fromAtmosphereUid,
			);
			expect(advanced.transition?.progress).toBeGreaterThan(0);
			expect(projections).toBe(3);
			publication.acknowledgeFn(frames[2].publicationId);
			const unchanged = session.getTransitionSnapshotFn();
			publication.dirtyFn();
			await vi.waitFor(() => {
				expect(failures).toEqual([]);
				expect(frames).toHaveLength(4);
			});
			expect(frames[3].throughSequence).toBe(unchanged.sequence);
			expect(frames[3].board).toBeUndefined();
			publication.acknowledgeFn(frames[3].publicationId);
			await Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							runtime,
							[
								{
									type: "space:reset",
									space,
									spaceUid: runtime.spaces.find(({ id }) => id === space)!
										.activeDef,
								},
							],
						] as const),
					),
				),
			);
			expect(session.getSnapshotFn()).toBe(unchanged.runtime);
			await vi.waitFor(() => {
				expect(failures).toEqual([]);
				expect(frames).toHaveLength(5);
			});
			expect(frames[4].throughSequence).toBeGreaterThan(unchanged.sequence);
			expect(frames[4].board).toMatchObject({
				kind: "replace",
				value: {
					boardEpoch: 1,
					navigationNotice: {
						reason: "rebuilt",
					},
				},
			});
		} finally {
			publication?.stopFn();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await Effect.runPromise(session.disposeWithoutSaveFx);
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
