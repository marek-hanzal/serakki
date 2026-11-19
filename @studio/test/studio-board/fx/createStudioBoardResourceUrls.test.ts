import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createStudioBoardGameFx } from "~studio/studio-board/fx/createStudioBoardGameFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";

const diagnostics = Effect.runSync(createTestApplicationDiagnosticsFx(() => undefined));
const games: StudioBoardGame[] = [];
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
	for (const game of games.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});

it.each([
	"native",
	"renewable",
] as const)(
	"retains the Board %s media lease after an independent presentation lease closes",
	async (mode) => {
		const released: number[] = [];
		const consumedFn = vi.fn();
		const readFn = vi.fn();
		let nextLease = 0;
		const urls: ProjectResourceUrls = {
			openSessionFx: () =>
				Effect.acquireRelease(
					Effect.sync(() => ++nextLease),
					(id) =>
						Effect.sync(() => {
							released.push(id);
						}),
				).pipe(
					Effect.map((id) => ({
						readUrlFn: ({ projectId, resourceUid, version, body }) => {
							if (released.includes(id)) throw new Error("Released lease");
							readFn({
								projectId,
								resourceUid,
								version,
								body,
							});
							const key = `test:${projectId}/${resourceUid}/${version}`;
							const source: MediaUrl =
								mode === "native"
									? key
									: {
											key,
											useFx: (consumeFx) =>
												Effect.sync(consumedFn).pipe(
													Effect.andThen(consumeFx(key)),
												),
										};
							return source;
						},
					})),
				),
		};
		const presentationScope = Effect.runSync(Scope.make());
		await Effect.runPromise(
			urls
				.openSessionFx(project.projectId)
				.pipe(Effect.provideService(Scope.Scope, presentationScope)),
		);
		const game = await Effect.runPromise(
			createStudioBoardGameFx({
				project,
				startPaused: false,
			}).pipe(
				Effect.provideService(ProjectResourceUrls, urls),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			),
		);
		games.push(game);
		expect(nextLease).toBe(2);
		await Effect.runPromise(Scope.close(presentationScope, Exit.void));
		expect(released).toEqual([
			1,
		]);
		const media = game.getResourceUrlFn(U.waterArtwork);
		expect(readMediaUrlKeyFn(media)).toBe(`test:${project.projectId}/${U.waterArtwork}/1-pack`);
		expect(readFn).toHaveBeenCalledExactlyOnceWith({
			projectId: project.projectId,
			resourceUid: U.waterArtwork,
			version: "1-pack",
			body: "pack",
		});
		expect(consumedFn).not.toHaveBeenCalled();
		expect(await Effect.runPromise(useMediaUrlFx(media, (url) => Effect.succeed(url)))).toBe(
			`test:${project.projectId}/${U.waterArtwork}/1-pack`,
		);
		expect(consumedFn).toHaveBeenCalledTimes(mode === "renewable" ? 1 : 0);
		await Effect.runPromise(game.disposeWithoutSaveFx);
		expect(released).toEqual([
			1,
			2,
		]);
		expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow("unavailable");
	},
);

it("rolls back the URL lease after failed host binding and retains the original failure", async () => {
	const failure = new Error("Board host binding rejected");
	let releases = 0;
	let childStopped = false;
	const urls: ProjectResourceUrls = {
		openSessionFx: () =>
			Effect.acquireRelease(
				Effect.succeed({
					readUrlFn: () => "test:unused",
				}),
				() =>
					Effect.sync(() => {
						if (transport.workers.length !== 1)
							throw new Error("Child was never acquired");
						childStopped = transport.workers[0]?.terminated === true;
						releases++;
					}),
			),
	};
	const exit = await Effect.runPromiseExit(
		createStudioBoardGameFx({
			project,
			startPaused: false,
		}).pipe(
			Effect.provideService(ProjectResourceUrls, urls),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
			Effect.provideService(RendererLifecycle, {
				...IdleRendererLifecycle,
				subscribeSimulationPauseFx: () => Effect.die(failure),
			}),
		),
	);
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isSuccess(exit)) throw new Error("Unexpected Board success");
	expect(Cause.squash(exit.cause)).toBe(failure);
	expect(releases).toBe(1);
	expect(childStopped).toBe(true);
});

it("joins interrupted disposal until the stopped game releases its URL lease exactly once", async () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const gate = Effect.runSync(Deferred.make<void>());
	let releases = 0;
	let childStopped = false;
	const urls: ProjectResourceUrls = {
		openSessionFx: () =>
			Effect.acquireRelease(
				Effect.succeed({
					readUrlFn: () => "test:live",
				}),
				() =>
					Effect.gen(function* () {
						if (transport.workers.length !== 1)
							throw new Error("Child was never acquired");
						childStopped = transport.workers[0]?.terminated === true;
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(gate);
						releases++;
					}),
			),
	};
	const game = await Effect.runPromise(
		createStudioBoardGameFx({
			project,
			startPaused: false,
		}).pipe(
			Effect.provideService(ProjectResourceUrls, urls),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
		),
	);
	const closing = Effect.runFork(game.disposeWithoutSaveFx);
	await Effect.runPromise(Deferred.await(entered));
	const interrupted = Effect.runFork(Fiber.interrupt(closing));
	const joined = Effect.runFork(game.disposeWithoutSaveFx);
	expect(childStopped).toBe(true);
	expect(releases).toBe(0);
	Effect.runSync(Deferred.succeed(gate, undefined));
	await Effect.runPromise(Fiber.join(interrupted));
	await Effect.runPromise(Fiber.join(joined));
	expect(releases).toBe(1);
});

it("releases Board media even if writing the session end diagnostic defects", async () => {
	const failure = new Error("Board session end diagnostic failed");
	const releaseFn = vi.fn();
	const game = await Effect.runPromise(
		createStudioBoardGameFx({
			project,
			startPaused: false,
		}).pipe(
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () =>
					Effect.acquireRelease(
						Effect.succeed({
							readUrlFn: () => "test:live",
						}),
						() => Effect.sync(releaseFn),
					),
			}),
			Effect.provideService(ApplicationDiagnostics, {
				...diagnostics,
				writeDiagnosticRecordFx: (record) =>
					record.event === "session-ended" ? Effect.die(failure) : Effect.void,
			}),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
		),
	);
	const exit = await Effect.runPromiseExit(game.disposeWithoutSaveFx);
	if (Exit.isSuccess(exit)) throw new Error("Unexpected Board disposal success");
	expect(Cause.squash(exit.cause)).toBe(failure);
	expect(transport.workers[0]?.terminated).toBe(true);
	expect(releaseFn).toHaveBeenCalledOnce();
	expect(() => game.getResourceUrlFn(U.waterArtwork)).toThrow("unavailable");
});
