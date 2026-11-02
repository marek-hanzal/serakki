import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Layer, SubscriptionRef } from "effect";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

import { afterEach, vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";

afterEach(() => vi.unstubAllGlobals());

const HostLayer = Layer.mergeAll(
	Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(ProjectResourceUrls, {
		openSessionFx: Effect.succeed({
			readUrlFn: () => "test:board",
		}),
	}),
);

describe("Board batch Cause boundary", () => {
	for (const [label, cause] of [
		[
			"defect",
			Cause.die(new Error("Capture defect")),
		],
		[
			"failure and defect",
			Cause.combine(
				Cause.fail(new Error("Capture rejected")),
				Cause.die(new Error("Capture cleanup defect")),
			),
		],
		[
			"failure and interruption",
			Cause.combine(Cause.fail(new Error("Capture rejected")), Cause.interrupt(123)),
		],
		[
			"sibling failures",
			Cause.combine(
				Cause.fail(new Error("Capture rejected")),
				Cause.fail(new Error("Capture cleanup rejected")),
			),
		],
		[
			"interruption",
			Cause.interrupt(123),
		],
	] as const) {
		it.effect(
			`propagates exact ${label} without losing committed prefix or retaining admission`,
			() =>
				Effect.gen(function* () {
					const transport = yield* createGameWorkerTransportFixtureFx();
					vi.stubGlobal("Worker", transport.Worker);
					const owner = yield* createStudioBoardGameResourceFx().pipe(
						Effect.provide(HostLayer),
					);
					try {
						yield* owner.syncFx(project);
						const before = yield* SubscriptionRef.get(owner.state);
						if (before.type !== "ready") throw new Error("Board unavailable.");
						const unregisterFn = owner.registerSceneCaptureFn(
							before.resource.game,
							Effect.failCause(cause),
						);
						const exit = yield* Effect.exit(
							owner.runCommandsFx(project, [
								{
									id: "committed",
									type: "mode",
									data: {
										mode: "manual",
									},
								},
								{
									id: "broken",
									type: "screenshot",
								},
								{
									id: "must-not-run",
									type: "reset",
								},
							]),
						);
						if (Exit.isSuccess(exit)) throw new Error("Batch swallowed its Cause.");
						expect(exit.cause.reasons.map((reason) => reason.toJSON())).toEqual(
							cause.reasons.map((reason) => reason.toJSON()),
						);
						expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
						expect(yield* SubscriptionRef.get(owner.state)).toBe(before);
						unregisterFn();
						const next = yield* owner.runCommandsFx(project, [
							{
								id: "recovery",
								type: "runtime",
							},
						]);
						expect(next.status).toBe("success");
					} finally {
						yield* owner.shutdownFx;
					}
				}),
		);
	}

	it.effect("retains settled step outcomes only for an isolated typed rejection", () =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const owner = yield* createStudioBoardGameResourceFx().pipe(Effect.provide(HostLayer));
			try {
				yield* owner.syncFx(project);
				const before = yield* SubscriptionRef.get(owner.state);
				if (before.type !== "ready") throw new Error("Board unavailable.");
				const unregisterFn = owner.registerSceneCaptureFn(
					before.resource.game,
					Effect.fail(new Error("Capture rejected")),
				);
				const result = yield* owner.runCommandsFx(project, [
					{
						id: "committed",
						type: "mode",
						data: {
							mode: "manual",
						},
					},
					{
						id: "broken",
						type: "screenshot",
					},
					{
						id: "must-not-run",
						type: "reset",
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
						id: "committed",
						status: "success",
					},
					{
						id: "broken",
						status: "failed",
					},
					{
						id: "must-not-run",
						status: "skipped",
					},
				]);
				expect(result.steps[1]).toMatchObject({
					error: "Error: Capture rejected",
				});
				expect(yield* SubscriptionRef.get(owner.state)).toBe(before);
				expect(yield* SubscriptionRef.get(owner.manualMode)).toBe(true);
				unregisterFn();
			} finally {
				yield* owner.shutdownFx;
			}
		}),
	);
});
