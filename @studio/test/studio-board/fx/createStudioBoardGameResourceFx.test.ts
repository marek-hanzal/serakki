import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Deferred, Effect, Exit, Fiber, Scope, SubscriptionRef } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { describe, expect, it } from "@effect/vitest";
import { afterEach, beforeEach, vi } from "vitest";
import { TestClock } from "effect/testing";

import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import * as BoardGameFactory from "~studio/studio-board/fx/createStudioBoardGameFx";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import {
	StudioTestUids as U,
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	projectId: "studio-board",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

const createRemoteProject = (revision: number): ProjectPayloadSchema.Type => ({
	...createProject(revision),
	config: prepareGameConfigFn({
		...studioTestPayload.config,
		items: {
			...studioTestPayload.config.items,
			[U.water]: {
				...studioTestPayload.config.items[U.water],
				ui: "production",
				production: {
					lines: [
						createLine({
							uid: 2001,
							outcome: {
								type: "sequence",
								outcome: [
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
											spaceUid: U.initial,
										},
									},
								],
							},
						}),
					],
				},
			},
		},
	}),
});

// Admit the off-view room through one real paid Line before reset/relocation assertions.
const initializeRemoteFx = (owner: StudioBoardGameResource, game: StudioBoardGame) =>
	Effect.gen(function* () {
		yield* owner.setModeFx("manual", game);
		yield* requestGameWorkerFx({
			game,
			request: {
				op: "session.activate",
				payload: {},
			},
		});
		const {
			value: { instances },
		} = yield* requestGameWorkerFx({
			game,
			request: {
				op: "studio.instances",
				payload: {},
			},
		});
		const actor = instances.find(({ itemUid }) => itemUid === U.water);
		if (actor === undefined) throw new Error("Missing actual navigation producer.");
		yield* requestGameWorkerFx({
			game,
			request: {
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: actor.itemId,
					productionUid: 2001,
				},
			},
		});
		yield* requestGameWorkerFx({
			game,
			request: {
				op: "simulation.advance",
				payload: {
					steps: 1,
				},
			},
		});
		const { value } = yield* requestGameWorkerFx({
			game,
			request: {
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "world",
					},
				},
			},
		});
		if (value.kind !== "world") throw new Error("Missing canonical world snapshot.");
		const remote = value.value.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
		);
		if (remote === undefined) throw new Error("Navigation did not issue the remote room.");
		expect(game.getStatusFn().currentSpace).not.toBe(remote.id);
		return remote.id;
	});

let transportScope: Scope.Closeable;
let transport: Effect.Success<ReturnType<typeof createGameWorkerTransportFixtureFx>>;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("Board Scenario createStudioBoardGameResourceFx", () => {
	it("pins selected host services across deferred Board creation, reset and release", async () => {
		const subscribeSimulationPauseFx = vi.fn(IdleRendererLifecycle.subscribeSimulationPauseFx);
		const lifecycle = {
			...IdleRendererLifecycle,
			subscribeSimulationPauseFx,
		};
		const records: DiagnosticRecordSchema.Type[] = [];
		const diagnostics: ApplicationDiagnostics = {
			writeApplicationLogFx: () => Effect.die("Unused application log"),
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		};
		const identities: ProjectResourceUrls.Identity[] = [];
		const urls: ProjectResourceUrls = {
			openSessionFx: () =>
				Effect.succeed({
					readUrlFn: (identity) => {
						identities.push(identity);
						return "test:selected-host";
					},
				}),
		};

		let nextSession = 0;
		const identityFx = Effect.sync(() => `selected-board-${++nextSession}`);
		const owner = await Effect.runPromise(
			createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RuntimeIdentityFx, identityFx),
				Effect.provideService(ProjectResourceUrls, urls),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
				Effect.provideService(RendererLifecycle, lifecycle),
			),
		);
		const decoy: ApplicationDiagnostics = {
			...diagnostics,
			writeDiagnosticRecordFx: () => Effect.die("Wrong diagnostics owner"),
		};
		const runFn = <Value, Error>(effect: Effect.Effect<Value, Error>) =>
			Effect.runPromise(
				effect.pipe(
					Effect.provideService(ApplicationDiagnostics, decoy),
					Effect.provideService(RuntimeIdentityFx, Effect.succeed("caller-board")),
					Effect.provideService(ProjectResourceUrls, {
						openSessionFx: () => Effect.die("Wrong URL host"),
					}),
					Effect.provideService(RendererLifecycle, {
						...IdleRendererLifecycle,
						subscribeSimulationPauseFx: () => Effect.die("Wrong lifecycle host"),
					}),
				),
			);
		const project = createProject(1);
		await runFn(owner.syncFx(project));
		const state = await Effect.runPromise(SubscriptionRef.get(owner.state));
		expect(state.type).toBe("ready");
		if (state.type !== "ready") throw new Error("Board is missing");
		expect(state.resource.game).toMatchObject({
			projectId: "studio-board",
			projectRevision: 1,
		});
		expect(state.resource.game.sessionId).toBe("selected-board-1");
		expect(state.resource.game.getStatusFn().lifecycle).toBe("prepared");
		expect(identities).toEqual([]);
		expect(state.resource.game.getResourceUrlFn(U.waterArtwork)).toBe("test:selected-host");
		expect(identities).toEqual([
			{
				projectId: "studio-board",
				resourceUid: U.waterArtwork,
				version: "1-pack",
				body: "pack",
			},
		]);
		await runFn(owner.resetFx(project, state.resource.game));
		const reset = await Effect.runPromise(SubscriptionRef.get(owner.state));
		if (reset.type !== "ready") throw new Error("Reset Board is missing");
		expect(reset.resource.game).not.toBe(state.resource.game);
		expect(reset.resource.game).toMatchObject({
			projectId: "studio-board",
			projectRevision: 1,
		});
		expect(reset.resource.game.sessionId).toBe("selected-board-2");
		expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(2);
		expect(reset.resource.game.getResourceUrlFn(U.waterArtwork)).toBe("test:selected-host");
		await runFn(owner.shutdownFx);
		expect(records.filter((record) => record.event === "session-started")).toHaveLength(2);
		expect(records.filter((record) => record.event === "session-ended")).toHaveLength(2);
	});

	it("waits for the newly rendered Board scene before capturing after reset", async () => {
		const owner = await Effect.runPromise(
			createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);
		const project = createProject(1);
		await Effect.runPromise(owner.syncFx(project));
		const first = await Effect.runPromise(SubscriptionRef.get(owner.state));
		if (first.type !== "ready") throw new Error("Board is missing.");
		let oldCaptureCount = 0;
		const unregisterOldFn = owner.registerSceneCaptureFn(
			first.resource.game,
			Effect.sync(() => {
				oldCaptureCount++;
				return "data:image/png;base64,old";
			}),
		);
		const batch = Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "reset-before-capture",
					type: "reset",
				},
				{
					id: "new-image",
					type: "screenshot",
				},
			]),
		);
		let refreshedGame: StudioBoardGame | undefined;
		await vi.waitFor(async () => {
			const state = await Effect.runPromise(SubscriptionRef.get(owner.state));
			expect(state.type).toBe("ready");
			if (state.type !== "ready") return;
			expect(state.resource.game).not.toBe(first.resource.game);
			refreshedGame = state.resource.game;
		});
		if (refreshedGame === undefined) throw new Error("Reset Board is missing.");
		const unregisterNewFn = owner.registerSceneCaptureFn(
			refreshedGame,
			Effect.succeed("data:image/png;base64,new"),
		);
		const result = await batch;
		expect(result.screenshots).toEqual([
			{
				id: "new-image",
				dataUrl: "data:image/png;base64,new",
			},
		]);
		expect(oldCaptureCount).toBe(0);
		unregisterNewFn();
		unregisterOldFn();
		await Effect.runPromise(owner.releaseCurrentFx);
	});

	it.effect("keeps a late-registered Board capture alive beyond the registration deadline", () =>
		Effect.gen(function* () {
			const screenshotStarted = yield* Deferred.make<void>();
			const captureEntered = yield* Deferred.make<void>();
			const releaseCapture = yield* Deferred.make<void>();
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					yield* createHttpProjectResourceUrlsFx({
						baseUrl: "http://localhost/api",
					}),
				),
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: (record) =>
						record.event === "board-command-step" &&
						record.data?.commandId === "late-image" &&
						record.data?.status === "started"
							? Deferred.succeed(screenshotStarted, undefined).pipe(Effect.asVoid)
							: Effect.void,
				}),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board is missing.");
			const batch = yield* Effect.forkChild(
				owner.runCommandsFx(project, [
					{
						id: "late-image",
						type: "screenshot",
					},
				]),
			);
			let unregisterFn: (() => void) | undefined;
			try {
				yield* Deferred.await(screenshotStarted);
				yield* Effect.yieldNow;
				yield* TestClock.adjust(1_000);
				expect(batch.pollUnsafe()).toBeUndefined();
				unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Deferred.succeed(captureEntered, undefined).pipe(
						Effect.andThen(Deferred.await(releaseCapture)),
						Effect.as("data:image/png;base64,late"),
					),
				);
				yield* Deferred.await(captureEntered);
				yield* TestClock.adjust(4_000);
				expect(batch.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(releaseCapture, undefined);
				const result = yield* Fiber.join(batch);
				expect(result.status).toBe("success");
				expect(result.screenshots).toEqual([
					{
						id: "late-image",
						dataUrl: "data:image/png;base64,late",
					},
				]);
			} finally {
				unregisterFn?.();
				yield* Fiber.interrupt(batch);
				yield* owner.releaseCurrentFx;
			}
		}),
	);

	it.effect(
		"fails and retires an unsettled screenshot at its deadline, skipping the later Board command",
		() =>
			Effect.gen(function* () {
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(createTestApplicationDiagnosticsFx(() => undefined)),
					),
				);
				const project = createProject(1);
				yield* owner.syncFx(project);
				const state = yield* SubscriptionRef.get(owner.state);
				if (state.type !== "ready") throw new Error("Board is missing.");
				const entered = yield* Deferred.make<void>();
				let cancelled = false;
				const unregisterFn = owner.registerSceneCaptureFn(
					state.resource.game,
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Effect.never),
						Effect.ensuring(
							Effect.sync(() => {
								cancelled = true;
							}),
						),
					),
				);
				const batch = yield* Effect.forkChild(
					owner.runCommandsFx(project, [
						{
							id: "unsettled-image",
							type: "screenshot",
						},
						{
							id: "later-board",
							type: "board",
							data: {},
						},
					]),
				);
				yield* Deferred.await(entered);
				yield* TestClock.adjust(14999);
				expect(batch.pollUnsafe()).toBeUndefined();
				yield* TestClock.adjust(1);
				const result = yield* Fiber.join(batch);
				expect(result.status).toBe("failed");
				expect(result.steps).toMatchObject([
					{
						id: "unsettled-image",
						status: "failed",
						error: expect.stringContaining(
							"The Board screenshot did not finish rendering.",
						),
					},
					{
						id: "later-board",
						status: "skipped",
					},
				]);
				expect(result.screenshots).toEqual([]);
				expect(cancelled).toBe(true);
				unregisterFn();
				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect("stops a batch at its first failed step without undoing its earlier template", () =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createRemoteProject(1);
			yield* owner.syncFx(project);
			const ready = yield* SubscriptionRef.get(owner.state);
			if (ready.type !== "ready") throw new Error("Missing ready Board.");
			const remoteSpace = yield* initializeRemoteFx(owner, ready.resource.game);
			const result = yield* owner.runCommandsFx(project, [
				{
					id: "mode-6",
					type: "mode",
					data: {
						mode: "manual",
					},
				},
				{
					id: "reset_space-7",
					type: "reset_space",
					data: {
						spaceUid: U.initial,
						space: remoteSpace,
					},
				},
				{
					id: "reset_space-8",
					type: "reset_space",
					data: {
						spaceUid: 999991,
						space: remoteSpace,
					},
				},
				{
					id: "must-not-run",
					type: "board",
					data: {},
				},
			]);
			expect(result.status).toBe("failed");
			expect(
				result.steps.map(({ id, status }) => ({
					id,
					status,
				})),
			).toEqual([
				{
					id: "mode-6",
					status: "success",
				},
				{
					id: "reset_space-7",
					status: "success",
				},
				{
					id: "reset_space-8",
					status: "failed",
				},
				{
					id: "must-not-run",
					status: "skipped",
				},
			]);
			const state = yield* SubscriptionRef.get(owner.state);
			if (state.type !== "ready") throw new Error("Board is missing.");
			const remote = yield* requestGameWorkerFx({
				game: state.resource.game,
				request: {
					op: "board.read",
					payload: {
						space: remoteSpace,
					},
				},
			});
			expect(remote.value).toMatchObject({
				kind: "ready",
				board: {
					spaceUid: U.initial,
				},
			});
			const instances = yield* requestGameWorkerFx({
				game: state.resource.game,
				request: {
					op: "studio.instances",
					payload: {},
				},
			});
			const water = instances.value.instances[0];
			if (water === undefined) throw new Error("Missing live fixture Item.");
			const transferred = yield* owner.runCommandsFx(project, [
				{
					id: "fixture-transfer",
					type: "relocate_item",
					data: {
						itemId: water.itemId,
						targetSpace: remoteSpace,
						x: 1,
						y: 0,
					},
				},
				{
					id: "observe-transfer",
					type: "instances",
					data: {
						itemIds: [
							water.itemId,
						],
					},
				},
			]);
			expect(transferred.steps[0]).toMatchObject({
				status: "success",
				type: "relocate_item",
				result: {
					itemId: water.itemId,
					previousLocation: water.location,
					location: {
						space: remoteSpace,
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			});
			expect(transferred.steps[1]).toMatchObject({
				status: "success",
				type: "instances",
				result: {
					instances: [
						{
							itemId: water.itemId,
							location: {
								space: remoteSpace,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					],
				},
			});

			yield* owner.releaseCurrentFx;
		}),
	);
	it.effect("resets inside a batch and continues against the fresh Board in manual mode", () =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createRemoteProject(1);
			yield* owner.syncFx(project);
			const before = yield* SubscriptionRef.get(owner.state);
			if (before.type !== "ready") throw new Error("Initial Board is missing.");
			const remoteSpace = yield* initializeRemoteFx(owner, before.resource.game);
			const result = yield* owner.runCommandsFx(project, [
				{
					id: "mode-10",
					type: "mode",
					data: {
						mode: "manual",
					},
				},
				{
					id: "reset_space-11",
					type: "reset_space",
					data: {
						spaceUid: U.initial,
						space: remoteSpace,
					},
				},
				{
					id: "reset-12",
					type: "reset",
				},
				{
					id: "tick-14",
					type: "tick",
					data: {
						elapsedMs: 100,
					},
				},
				{
					id: "before-clock-assignment",
					type: "runtime",
				},
				{
					id: "assign-clock",
					type: "set_time",
					data: {
						time: 360.125,
					},
				},
				{
					id: "after-clock-assignment",
					type: "runtime",
				},
			]);
			expect(result.status).toBe("success");
			const [, , , , beforeAssignment, assignment, afterAssignment] = result.steps;
			if (
				beforeAssignment?.status !== "success" ||
				beforeAssignment.type !== "runtime" ||
				afterAssignment?.status !== "success" ||
				afterAssignment.type !== "runtime"
			)
				throw new Error("Expected world snapshots around the clock assignment.");
			expect(assignment).toMatchObject({
				type: "set_time",
				result: {
					time: 360.125,
				},
			});
			expect(beforeAssignment.result).toMatchObject({
				time: 720.0375,
			});
			expect(afterAssignment.result).toEqual({
				...beforeAssignment.result,
				time: 360.125,
			});
			const after = yield* SubscriptionRef.get(owner.state);
			if (after.type !== "ready") throw new Error("Reset Board is missing.");
			expect(after.resource.game).not.toBe(before.resource.game);
			const remote = yield* requestGameWorkerFx({
				game: after.resource.game,
				request: {
					op: "board.read",
					payload: {
						space: remoteSpace,
					},
				},
			});
			expect(remote.value).toEqual({
				kind: "not-found",
			});
			const { value: resetWorld } = yield* requestGameWorkerFx({
				game: after.resource.game,
				request: {
					op: "studio.inspectState",
					payload: {
						focus: {
							kind: "world",
						},
					},
				},
			});
			if (resetWorld.kind !== "world") throw new Error("Missing reset world.");
			expect(
				resetWorld.value.spaces.some(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
				),
			).toBe(false);
			expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
			yield* owner.releaseCurrentFx;
		}),
	);
	it.effect("reset restores authored start and ignores requests from the discarded game", () =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);
			const project = createProject(1);
			yield* owner.syncFx(project);
			const before = yield* SubscriptionRef.get(owner.state);
			if (before.type !== "ready") throw new Error("Initial game is missing.");
			const oldGame = before.resource.game;
			yield* requestGameWorkerFx({
				game: oldGame,
				request: {
					op: "session.activate",
					payload: {},
				},
			});
			const start = yield* requestGameWorkerFx({
				game: oldGame,
				request: {
					op: "studio.instances",
					payload: {},
				},
			});
			const startItems = start.value.instances.map(({ itemUid, location }) => ({
				itemUid,
				location,
			}));
			yield* requestGameWorkerFx({
				game: oldGame,
				request: {
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.water,
						origin: {
							space: oldGame.getStatusFn().currentSpace,
							position: {
								x: 1,
								y: 0,
							},
						},
					},
				},
			});
			const populated = yield* requestGameWorkerFx({
				game: oldGame,
				request: {
					op: "studio.instances",
					payload: {},
				},
			});
			expect(populated.value.instances).toHaveLength(startItems.length + 1);

			yield* owner.resetFx(project, oldGame);
			const after = yield* SubscriptionRef.get(owner.state);
			if (after.type !== "ready") throw new Error("Reset game is missing.");
			expect(after.resource.game).not.toBe(oldGame);
			yield* requestGameWorkerFx({
				game: after.resource.game,
				request: {
					op: "session.activate",
					payload: {},
				},
			});
			const restored = yield* requestGameWorkerFx({
				game: after.resource.game,
				request: {
					op: "studio.instances",
					payload: {},
				},
			});
			expect(
				restored.value.instances.map(({ itemUid, location }) => ({
					itemUid,
					location,
				})),
			).toEqual(startItems);
			yield* owner.resetFx(project, oldGame);
			expect(yield* SubscriptionRef.get(owner.state)).toBe(after);
			yield* owner.releaseCurrentFx;
			yield* owner.resetFx(project, after.resource.game);
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "idle",
			});
		}),
	);

	it.effect("publishes a replacement only after the exact previous revision is discarded", () =>
		Effect.gen(function* () {
			const releaseGate = yield* Deferred.make<void>();
			const releaseEntered = yield* Deferred.make<void>();
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);

			yield* owner.syncFx(createProject(1));
			const initial = yield* SubscriptionRef.get(owner.state);
			if (initial.type !== "ready") throw new Error("Initial Studio game is missing.");
			expect(
				yield* initial.resource.game.presentation.registerFx(
					Deferred.succeed(releaseEntered, undefined).pipe(
						Effect.andThen(Deferred.await(releaseGate)),
					),
				),
			).not.toBeNull();
			yield* owner.syncFx(createProject(1));
			expect(yield* SubscriptionRef.get(owner.state)).toBe(initial);
			const replacement = yield* owner.publishFx(createProject(2)).pipe(Effect.forkChild);
			yield* Deferred.await(releaseEntered);

			expect(transport.workers).toHaveLength(1);
			expect(transport.workers[0]?.terminated).toBe(false);
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "loading",
				projectId: "studio-board",
				projectRevision: 2,
			});

			yield* Deferred.succeed(releaseGate, undefined);
			yield* Fiber.join(replacement);
			const state = yield* SubscriptionRef.get(owner.state);
			expect(state.type).toBe("ready");
			if (state.type !== "ready") throw new Error("Replacement Studio game is missing.");
			expect(state.resource.game.projectRevision).toBe(2);
			expect(transport.workers).toHaveLength(2);
			expect(transport.workers[0]?.terminated).toBe(true);
			expect(transport.workers[1]?.terminated).toBe(false);

			yield* owner.releaseCurrentFx;
			yield* owner.releaseCurrentFx;
			expect(transport.workers).toHaveLength(2);
			expect(transport.workers[1]?.terminated).toBe(true);
		}),
	);

	it.effect(
		"keeps a failed disposal visible and retries it before creating the next revision",
		() =>
			Effect.gen(function* () {
				const disposalError = new Cause.UnknownError(new Error("revision disposal failed"));
				let failFirstDisposal = true;
				const createStudioBoardGameFx = BoardGameFactory.createStudioBoardGameFx;
				vi.spyOn(BoardGameFactory, "createStudioBoardGameFx").mockImplementation((props) =>
					createStudioBoardGameFx(props).pipe(
						Effect.map((game) => {
							if (game.projectRevision !== 1) return game;
							const disposeWithoutSaveFx = Effect.suspend(() => {
								if (failFirstDisposal) {
									failFirstDisposal = false;
									return Effect.fail(disposalError);
								}
								return game.disposeWithoutSaveFx;
							});
							return {
								...game,
								disposeFx: disposeWithoutSaveFx,
								disposeWithoutSaveFx,
							};
						}),
					),
				);
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
					Effect.provideService(
						ProjectResourceUrls,
						Effect.runSync(
							createHttpProjectResourceUrlsFx({
								baseUrl: "http://localhost/api",
							}),
						),
					),
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				);

				yield* owner.syncFx(createProject(1));
				yield* owner.syncFx(createProject(2));
				const failed = yield* SubscriptionRef.get(owner.state);
				expect(failed).toEqual({
					type: "failed",
					projectId: "studio-board",
					projectRevision: 2,
				});
				expect(transport.workers).toHaveLength(1);
				expect(transport.workers[0]?.terminated).toBe(false);

				yield* owner.syncFx(createProject(1));
				expect(yield* SubscriptionRef.get(owner.state)).toBe(failed);
				expect(transport.workers).toHaveLength(1);
				expect(transport.workers[0]?.terminated).toBe(false);

				yield* owner.syncFx(createProject(2));
				const recovered = yield* SubscriptionRef.get(owner.state);
				expect(recovered.type).toBe("ready");
				if (recovered.type !== "ready")
					throw new Error("Recovered Studio game is missing.");
				expect(recovered.resource.game.projectRevision).toBe(2);
				expect(transport.workers).toHaveLength(2);
				expect(transport.workers[0]?.terminated).toBe(true);

				yield* owner.releaseCurrentFx;
			}),
	);

	it.effect("keeps a failed newer creation visible when a stale revision arrives", () =>
		Effect.gen(function* () {
			const creationError = new RendererLifecycleError({
				operation: "subscribe-simulation-pause",
				cause: new Error("revision creation failed"),
			});
			const subscribeSimulationPauseFx = vi
				.fn(IdleRendererLifecycle.subscribeSimulationPauseFx)
				.mockImplementationOnce(IdleRendererLifecycle.subscribeSimulationPauseFx)
				.mockImplementationOnce(() => Effect.fail(creationError));
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(RendererLifecycle, {
					...IdleRendererLifecycle,
					subscribeSimulationPauseFx,
				}),
				Effect.provideService(
					ProjectResourceUrls,
					Effect.runSync(
						createHttpProjectResourceUrlsFx({
							baseUrl: "http://localhost/api",
						}),
					),
				),
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			);

			yield* owner.syncFx(createProject(1));
			yield* owner.syncFx(createProject(2));
			const failed = yield* SubscriptionRef.get(owner.state);
			expect(failed).toEqual({
				type: "failed",
				projectId: "studio-board",
				projectRevision: 2,
			});
			expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(2);
			expect(transport.workers[1]?.terminated).toBe(true);

			yield* owner.syncFx(createProject(1));
			expect(yield* SubscriptionRef.get(owner.state)).toBe(failed);
			expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(2);
			expect(transport.workers[1]?.terminated).toBe(true);

			yield* owner.syncFx(createProject(2));
			const recovered = yield* SubscriptionRef.get(owner.state);
			expect(recovered.type).toBe("ready");
			if (recovered.type !== "ready") throw new Error("Revision 2 did not recover.");
			expect(recovered.resource.game.projectRevision).toBe(2);
			expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(3);
			expect(transport.workers).toHaveLength(3);

			yield* owner.releaseCurrentFx;
		}),
	);
});
