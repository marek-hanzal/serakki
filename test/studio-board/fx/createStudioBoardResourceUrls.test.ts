import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createStudioBoardGameFx } from "~/studio-board/fx/createStudioBoardGameFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import type { GameSession } from "~/game-session/type/GameSession";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";

const state = vi.hoisted(
	(): {
		session: GameSession | undefined;
		bootstrapError: Error | undefined;
	} => ({
		session: undefined,
		bootstrapError: undefined,
	}),
);
vi.mock("~/game-session/fx/createGameSessionFx", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/game-session/fx/createGameSessionFx")>();
	return {
		createGameSessionFx: (...args: Parameters<typeof original.createGameSessionFx>) =>
			original.createGameSessionFx(...args).pipe(
				Effect.tap((session) =>
					Effect.sync(() => {
						state.session = session;
					}),
				),
			),
	};
});
vi.mock("~/game-start/fx/startFx", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/game-start/fx/startFx")>();
	return {
		startFx: () =>
			state.bootstrapError === undefined
				? original.startFx()
				: Effect.fail(state.bootstrapError),
	};
});

const diagnostics = Effect.runSync(createTestApplicationDiagnosticsFx(() => undefined));
const games: GameSession[] = [];
beforeEach(() => {
	state.session = undefined;
	state.bootstrapError = undefined;
});
afterEach(async () => {
	for (const game of games.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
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
			openSessionFx: Effect.acquireRelease(
				Effect.sync(() => ++nextLease),
				(id) =>
					Effect.sync(() => {
						released.push(id);
					}),
			).pipe(
				Effect.map((id) => ({
					readUrlFn: ({ projectId, resourceUid, version }) => {
						if (released.includes(id)) throw new Error("Released lease");
						readFn({
							projectId,
							resourceUid,
							version,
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
			urls.openSessionFx.pipe(Effect.provideService(Scope.Scope, presentationScope)),
		);
		const game = await Effect.runPromise(
			createStudioBoardGameFx({
				project,
			}).pipe(
				Effect.provideService(ProjectResourceUrls, urls),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
			),
		);
		games.push(game);
		expect(nextLease).toBe(2);
		await Effect.runPromise(Scope.close(presentationScope, Exit.void));
		expect(released).toEqual([
			1,
		]);
		const media = game.getResourceUrlFn("item-water");
		expect(readMediaUrlKeyFn(media)).toBe(`test:${project.projectId}/item-water/1`);
		expect(readFn).toHaveBeenCalledExactlyOnceWith({
			projectId: project.projectId,
			resourceUid: "item-water",
			version: "1",
		});
		expect(consumedFn).not.toHaveBeenCalled();
		expect(await Effect.runPromise(useMediaUrlFx(media, (url) => Effect.succeed(url)))).toBe(
			`test:${project.projectId}/item-water/1`,
		);
		expect(consumedFn).toHaveBeenCalledTimes(mode === "renewable" ? 1 : 0);
		await Effect.runPromise(game.disposeWithoutSaveFx);
		expect(released).toEqual([
			1,
			2,
		]);
		expect(() => game.getResourceUrlFn("item-water")).toThrow("unavailable");
	},
);

it("rolls back the URL lease after failed Board bootstrap and retains the original failure", async () => {
	const failure = new Error("Board bootstrap rejected");
	state.bootstrapError = failure;
	let releases = 0;
	let childStopped = false;
	const urls: ProjectResourceUrls = {
		openSessionFx: Effect.acquireRelease(
			Effect.succeed({
				readUrlFn: () => "test:unused",
			}),
			() =>
				Effect.gen(function* () {
					if (state.session === undefined) throw new Error("Child was never acquired");
					childStopped = Exit.isFailure(
						yield* Effect.exit(state.session.runFx(Effect.void)),
					);
					releases++;
				}),
		),
	};
	const exit = await Effect.runPromiseExit(
		createStudioBoardGameFx({
			project,
		}).pipe(
			Effect.provideService(ProjectResourceUrls, urls),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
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
		openSessionFx: Effect.acquireRelease(
			Effect.succeed({
				readUrlFn: () => "test:live",
			}),
			() =>
				Effect.gen(function* () {
					if (state.session === undefined) throw new Error("Child was never acquired");
					childStopped = Exit.isFailure(
						yield* Effect.exit(state.session.runFx(Effect.void)),
					);
					yield* Deferred.succeed(entered, undefined);
					yield* Deferred.await(gate);
					releases++;
				}),
		),
	};
	const game = await Effect.runPromise(
		createStudioBoardGameFx({
			project,
		}).pipe(
			Effect.provideService(ProjectResourceUrls, urls),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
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
