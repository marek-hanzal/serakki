import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Deferred, Effect, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { createEditorBoardGameFx } from "~/editor-board/fx/createEditorBoardGameFx";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import {
	createGame,
	createGameFxMock,
	createHarness,
	createEditorBoardGameOwner,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

beforeEach(setUpGameLoadRouteTest);
afterEach(tearDownGameLoadRouteTest);

describe("game load editor handoff", () => {
	it("rejects a delayed Editor publication after installed Play owns the process", async () => {
		const project: ProjectPayloadSchema.Type = {
			projectId: "delayed-editor-project",
			title: editorTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
			revision: 1,
			config: prepareGameConfigFn(editorTestPayload.config),
			resources: editorTestResources,
		};
		const installedGame = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(installedGame));
		const createEditorResourceFx = vi.fn((candidate: ProjectPayloadSchema.Type) =>
			createEditorBoardGameFx({
				project: candidate,
			})
				.pipe(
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
		const editorOwner = await Effect.runPromise(
			createEditorBoardGameResourceFx({
				createResourceFx: createEditorResourceFx,
			}).pipe(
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
			editorOwner,
		);
		await rendererRuntime.runPromise(editorOwner.syncFx(project));
		const writeFinished = Effect.runSync(Deferred.make<void>());
		const committedProject = {
			...project,
			updatedAtMs: 2,
			revision: 2,
		};
		const delayedPublication = rendererRuntime.runPromise(
			Deferred.await(writeFinished).pipe(
				Effect.andThen(
					publishEditorProjectFx(project.projectId, {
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
			await rendererRuntime.runPromise(Atom.get(EditorProjectAtom(project.projectId))),
		).toEqual(committedProject);
		expect(await rendererRuntime.runPromise(SubscriptionRef.get(editorOwner.state))).toEqual({
			type: "idle",
		});
		expect(createEditorResourceFx).toHaveBeenCalledOnce();
	});

	it("waits for editor-game disposal before creating the installed Game", async () => {
		const releaseStarted = Effect.runSync(Deferred.make<void>());
		const releaseGate = Effect.runSync(Deferred.make<void>());
		const game = createGame();
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const editorOwner = createEditorBoardGameOwner(
			Deferred.succeed(releaseStarted, undefined).pipe(
				Effect.andThen(Deferred.await(releaseGate)),
			),
		);
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			editorOwner,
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

	it("refuses package creation after failed editor disposal and permits a clean retry", async () => {
		const releaseError = new Error("editor disposal failed");
		const game = createGame();
		let releaseAttempts = 0;
		createGameFxMock.mockReturnValue(Effect.succeed(game));
		const editorOwner = createEditorBoardGameOwner(
			Effect.suspend(() => {
				releaseAttempts += 1;
				return releaseAttempts === 1 ? Effect.fail(releaseError) : Effect.void;
			}),
		);
		const { rendererRuntime, router } = createHarness(
			`/desktop/action/load-game/${packageId}`,
			editorOwner,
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
