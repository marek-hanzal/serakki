import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Deferred, Effect, Exit, Scope, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { createStudioBoardGameFx } from "~/studio-board/fx/createStudioBoardGameFx";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { publishStudioProjectFx } from "~/authoring-session/fx/publishStudioProjectFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	createGame,
	createGameFxMock,
	createHarness,
	createStudioBoardGameOwner,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

beforeEach(setUpGameLoadRouteTest);
const scopes: Scope.Closeable[] = [];
afterEach(async () => {
	await tearDownGameLoadRouteTest();
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	vi.unstubAllGlobals();
});

describe("game load Studio handoff", () => {
	it("rejects a delayed Studio publication after installed Play owns the process", async () => {
		const scope = Effect.runSync(Scope.make());
		scopes.push(scope);
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
		const project: ProjectPayloadSchema.Type = {
			projectId: "delayed-studio-project",
			title: studioTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 1,
			config: prepareGameConfigFn(studioTestPayload.config),
			resources: studioTestResources,
		};
		const installedGame = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(installedGame));
		const createStudioResourceFx = vi.fn((candidate: ProjectPayloadSchema.Type) =>
			createStudioBoardGameFx({
				project: candidate,
			})
				.pipe(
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
				)
				.pipe(Effect.flatMap((game) => createGameEngineResourceFx(game))),
		);
		const studioOwner = await Effect.runPromise(
			createStudioBoardGameResourceFx({
				createResourceFx: createStudioResourceFx,
			}).pipe(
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
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			studioOwner,
		);
		await rendererRuntime.runPromise(studioOwner.syncFx(project));
		const writeFinished = Effect.runSync(Deferred.make<void>());
		const committedProject = {
			...project,
			updatedAtMs: 2,
			revision: 2,
		};
		const delayedPublication = rendererRuntime.runPromise(
			Deferred.await(writeFinished).pipe(
				Effect.andThen(
					publishStudioProjectFx(project.projectId, {
						project: committedProject,
					}),
				),
			),
		);

		const loading = router.load();
		await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;
		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory,
		).toBe(installedGame.directory);

		Effect.runSync(Deferred.succeed(writeFinished, undefined));
		await delayedPublication;

		expect(
			await rendererRuntime.runPromise(Atom.get(StudioProjectAtom(project.projectId))),
		).toEqual(committedProject);
		expect(await rendererRuntime.runPromise(SubscriptionRef.get(studioOwner.state))).toEqual({
			type: "idle",
		});
		expect(createStudioResourceFx).toHaveBeenCalledOnce();
	});

	it("waits for studio-game disposal before creating the installed Game", async () => {
		const releaseStarted = Effect.runSync(Deferred.make<void>());
		const releaseGate = Effect.runSync(Deferred.make<void>());
		const game = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const studioOwner = createStudioBoardGameOwner(
			Deferred.succeed(releaseStarted, undefined).pipe(
				Effect.andThen(Deferred.await(releaseGate)),
			),
		);
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			studioOwner,
		);

		const loading = router.load();
		await Effect.runPromise(Deferred.await(releaseStarted));

		expect(createGameFxMock).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();

		Effect.runSync(Deferred.succeed(releaseGate, undefined));
		await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;

		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory,
		).toBe(game.directory);
	});

	it("refuses package creation after failed Studio disposal and permits a clean retry", async () => {
		const releaseError = new Error("Studio disposal failed");
		const game = createGame();
		let releaseAttempts = 0;
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const studioOwner = createStudioBoardGameOwner(
			Effect.suspend(() => {
				releaseAttempts += 1;
				return releaseAttempts === 1 ? Effect.fail(releaseError) : Effect.void;
			}),
		);
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			studioOwner,
		);

		const loading = router.load();
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;
		const container = await renderRouter(router);

		expect(createGameFxMock).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
		expect(container.querySelector('[data-ui="ActionErrorPage"]')).not.toBeNull();

		await act(async () => {
			await router.navigate({
				to: "/desktop/main-menu",
				replace: true,
			});
			const retry = router.navigate({
				to: "/desktop/action/load-game/$packageId",
				params: {
					packageId,
				},
				replace: true,
			});
			await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalledOnce());
			await vi.advanceTimersByTimeAsync(2_500);
			await retry;
		});

		expect(releaseAttempts).toBe(2);
		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory,
		).toBe(game.directory);
	});
});
