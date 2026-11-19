import { afterEach, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { Cause, Effect, Exit, Layer, SubscriptionRef } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import * as BoardGameFactory from "~studio/studio-board/fx/createStudioBoardGameFx";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { failedCreationProject as project } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const createStudioBoardGameFx = BoardGameFactory.createStudioBoardGameFx;
type AcquiredBoardGame = Effect.Success<ReturnType<typeof createStudioBoardGameFx>>;
const interceptDisposal = (
	disposeFx: (game: AcquiredBoardGame) => AcquiredBoardGame["disposeWithoutSaveFx"],
) =>
	vi.spyOn(BoardGameFactory, "createStudioBoardGameFx").mockImplementation((props) =>
		createStudioBoardGameFx(props).pipe(
			Effect.map((game) => {
				const disposeWithoutSaveFx = disposeFx(game);
				return {
					...game,
					disposeFx: disposeWithoutSaveFx,
					disposeWithoutSaveFx,
				};
			}),
		),
	);

const HostLayer = Layer.mergeAll(
	Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(ProjectResourceUrls, {
		openSessionFx: () =>
			Effect.succeed({
				readUrlFn: () => "test:board",
			}),
	}),
);

const expectCauseFn = (exit: Exit.Exit<unknown, unknown>, cause: Cause.Cause<unknown>) => {
	if (Exit.isSuccess(exit)) throw new Error("Expected nonrecoverable failure.");
	expect(exit.cause.reasons.map((reason) => reason.toJSON())).toEqual(
		cause.reasons.map((reason) => reason.toJSON()),
	);
};

describe("Studio Board nonrecoverable lifecycle Causes", () => {
	it.effect(
		"retains acquisition Cause and blocks retry while leaving stale revisions inert",
		() =>
			Effect.gen(function* () {
				const transport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", transport.Worker);
				const creationError = new RendererLifecycleError({
					operation: "subscribe-simulation-pause",
					cause: new Error("Creation rejected"),
				});
				for (const cause of [
					Cause.combine(
						Cause.fail(creationError),
						Cause.die(new Error("Creation defect")),
					),
					Cause.combine(Cause.fail(creationError), Cause.interrupt()),
				]) {
					let attempts = 0;
					const owner = yield* createStudioBoardGameResourceFx().pipe(
						Effect.provideService(RendererLifecycle, {
							...IdleRendererLifecycle,
							subscribeSimulationPauseFx: () =>
								Effect.sync(() => {
									attempts += 1;
								}).pipe(Effect.andThen(Effect.failCause(cause))),
						}),
						Effect.provide(HostLayer),
					);
					expectCauseFn(yield* Effect.exit(owner.syncFx(project)), cause);
					const failed = yield* SubscriptionRef.get(owner.state);
					expect(failed).toMatchObject({
						type: "fatal",
						projectId: project.projectId,
						projectRevision: project.revision,
					});
					if (failed.type !== "fatal") throw new Error("Expected fatal Board state.");
					expectCauseFn(Exit.failCause(failed.cause), cause);
					expectCauseFn(yield* Effect.exit(owner.syncFx(project)), cause);
					yield* owner.syncFx({
						...project,
						revision: 0,
					});
					expect(yield* SubscriptionRef.get(owner.state)).toEqual(failed);
					expect(attempts).toBe(1);
					expect(transport.workers.at(-1)?.terminated).toBe(true);
					yield* owner.releaseCurrentFx;
				}
			}).pipe(Effect.scoped),
	);

	it.effect(
		"joins retained game disposal after a fatal replacement failure before creating any successor",
		() =>
			Effect.gen(function* () {
				const transport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", transport.Worker);
				const cause = Cause.combine(
					Cause.fail(new Cause.UnknownError(new Error("Disposal rejected"))),
					Cause.die(new Error("Disposal defect")),
				);
				let disposals = 0;
				interceptDisposal((game) =>
					Effect.suspend(() =>
						++disposals === 1 ? Effect.failCause(cause) : game.disposeWithoutSaveFx,
					),
				);
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
				);
				yield* owner.syncFx(project);
				const replacement = {
					...project,
					revision: 2,
				};
				expectCauseFn(yield* Effect.exit(owner.syncFx(replacement)), cause);
				const fatal = yield* SubscriptionRef.get(owner.state);
				expect(fatal).toMatchObject({
					type: "fatal",
					projectId: project.projectId,
					projectRevision: 2,
				});
				if (fatal.type !== "fatal") throw new Error("Expected fatal Board state.");
				expectCauseFn(Exit.failCause(fatal.cause), cause);
				expectCauseFn(yield* Effect.exit(owner.syncFx(replacement)), cause);
				expect(transport.workers).toHaveLength(1);
				expect(disposals).toBe(1);
				yield* owner.releaseCurrentFx;
				expect(disposals).toBe(2);
				expect(yield* SubscriptionRef.get(owner.state)).toEqual({
					type: "idle",
				});
			}).pipe(Effect.scoped),
	);

	it.effect("propagates pure acquisition interruption without publishing a retryable error", () =>
		Effect.gen(function* () {
			const owner = yield* createStudioBoardGameResourceFx().pipe(
				Effect.provideService(ProjectResourceUrls, {
					openSessionFx: () => Effect.interrupt,
				}),
				Effect.provide(HostLayer),
			);
			const result = yield* Effect.exit(owner.syncFx(project));
			expect(Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)).toBe(true);
			expect(yield* SubscriptionRef.get(owner.state)).toEqual({
				type: "loading",
				projectId: project.projectId,
				projectRevision: project.revision,
			});
			yield* owner.releaseCurrentFx;
		}),
	);

	it.effect("keeps shutdown best effort only for an isolated typed disposal rejection", () =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			for (const cause of [
				Cause.fail(new Cause.UnknownError(new Error("Disposal rejected"))),
				Cause.combine(
					Cause.fail(new Cause.UnknownError(new Error("Disposal rejected"))),
					Cause.die(new Error("Disposal defect")),
				),
			]) {
				let rejectDisposal = true;
				const spy = interceptDisposal((game) =>
					Effect.suspend(() =>
						rejectDisposal ? Effect.failCause(cause) : game.disposeWithoutSaveFx,
					),
				);
				const owner = yield* createStudioBoardGameResourceFx().pipe(
					Effect.provide(HostLayer),
				);
				yield* owner.syncFx(project);
				const exit = yield* Effect.exit(owner.shutdownFx);
				if (Cause.hasDies(cause)) expectCauseFn(exit, cause);
				else expect(Exit.isSuccess(exit)).toBe(true);
				expect(yield* SubscriptionRef.get(owner.state)).toMatchObject({
					type: Cause.hasDies(cause) ? "fatal" : "failed",
				});
				rejectDisposal = false;
				yield* owner.shutdownFx;
				spy.mockRestore();
				expect(yield* SubscriptionRef.get(owner.state)).toEqual({
					type: "idle",
				});
			}
		}).pipe(Effect.scoped),
	);
});
