// long-file: 555 lines; one Board owner lifecycle suite (host-service pinning, in-batch reset and relocation, start restoration, revision replacement, creation failure) over one remote-room bootstrap; screenshot capture is the .capture sibling.
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { StudioBoardTestHostLayer } from "~test/studio-board/support/StudioBoardTestHostLayer";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Deferred, Effect, Fiber, SubscriptionRef } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";

import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import * as BoardGameFactory from "~studio/studio-board/fx/createStudioBoardGameFx";
import { RendererLifecycleError } from "~/renderer/error/RendererLifecycleError";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import {
	createProject,
	installWorkerTransportFn,
} from "./createStudioBoardGameResourceFx.test/fixture";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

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
				op: "item.instances",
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
				op: "state.inspect",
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

const readTransportFn = installWorkerTransportFn();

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

	it.effect("resets inside a batch and continues against the fresh Board in manual mode", () =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provide(StudioBoardTestHostLayer),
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
					id: "assign-clock",
					type: "set_time",
					data: {
						timeOfDayMs: 21_607_500,
					},
				},
			]);
			expect(result.status).toBe("success");
			expect(result.steps[4]).toMatchObject({
				type: "set_time",
				result: {
					timeOfDayMs: 21_607_500,
				},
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
					op: "state.inspect",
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
				Effect.provide(StudioBoardTestHostLayer),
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
					op: "item.instances",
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
					op: "item.spawn",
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
					op: "item.instances",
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
					op: "item.instances",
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
				Effect.provide(StudioBoardTestHostLayer),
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

			expect(readTransportFn().workers).toHaveLength(1);
			expect(readTransportFn().workers[0]?.terminated).toBe(false);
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
			expect(readTransportFn().workers).toHaveLength(2);
			expect(readTransportFn().workers[0]?.terminated).toBe(true);
			expect(readTransportFn().workers[1]?.terminated).toBe(false);

			yield* owner.releaseCurrentFx;
			yield* owner.releaseCurrentFx;
			expect(readTransportFn().workers).toHaveLength(2);
			expect(readTransportFn().workers[1]?.terminated).toBe(true);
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
					Effect.provide(StudioBoardTestHostLayer),
				);

				yield* owner.syncFx(createProject(1));
				yield* owner.syncFx(createProject(2));
				const failed = yield* SubscriptionRef.get(owner.state);
				expect(failed).toEqual({
					type: "failed",
					projectId: "studio-board",
					projectRevision: 2,
				});
				expect(readTransportFn().workers).toHaveLength(1);
				expect(readTransportFn().workers[0]?.terminated).toBe(false);

				yield* owner.syncFx(createProject(1));
				expect(yield* SubscriptionRef.get(owner.state)).toBe(failed);
				expect(readTransportFn().workers).toHaveLength(1);
				expect(readTransportFn().workers[0]?.terminated).toBe(false);

				yield* owner.syncFx(createProject(2));
				const recovered = yield* SubscriptionRef.get(owner.state);
				expect(recovered.type).toBe("ready");
				if (recovered.type !== "ready")
					throw new Error("Recovered Studio game is missing.");
				expect(recovered.resource.game.projectRevision).toBe(2);
				expect(readTransportFn().workers).toHaveLength(2);
				expect(readTransportFn().workers[0]?.terminated).toBe(true);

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
				Effect.provide(StudioBoardTestHostLayer),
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
			expect(readTransportFn().workers[1]?.terminated).toBe(true);

			yield* owner.syncFx(createProject(1));
			expect(yield* SubscriptionRef.get(owner.state)).toBe(failed);
			expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(2);
			expect(readTransportFn().workers[1]?.terminated).toBe(true);

			yield* owner.syncFx(createProject(2));
			const recovered = yield* SubscriptionRef.get(owner.state);
			expect(recovered.type).toBe("ready");
			if (recovered.type !== "ready") throw new Error("Revision 2 did not recover.");
			expect(recovered.resource.game.projectRevision).toBe(2);
			expect(subscribeSimulationPauseFx).toHaveBeenCalledTimes(3);
			expect(readTransportFn().workers).toHaveLength(3);

			yield* owner.releaseCurrentFx;
		}),
	);
});
