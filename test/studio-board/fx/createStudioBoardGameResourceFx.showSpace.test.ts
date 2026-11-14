import { Effect, Exit, Scope, SubscriptionRef } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { failedCreationProject as base } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";

const project = {
	...base,
	config: {
		...base.config,
		start: {
			...base.config.start,
			initialSpaceUids: [
				"initial",
				"second",
			],
		},
	},
};
const home = '["global","initial"]';
const second = '["global","second"]';
afterEach(() => vi.unstubAllGlobals());

it("shows initialized Spaces in order before capture without rebuilding world state, and rejects unknown targets", async () => {
	const scope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () =>
					Effect.succeed({
						readUrlFn: () => "test:board",
					}),
			}),
		),
	);
	try {
		await Effect.runPromise(
			owner.syncFx(project, {
				launch: "manual",
				paused: true,
			}),
		);
		const state = SubscriptionRef.getUnsafe(owner.state);
		if (state.type !== "ready") throw Error("Board unavailable.");
		const game = state.resource.game;
		const unobserveFn = game.observeBoardFn();
		await vi.waitFor(() => expect(game.getViewFn().view.board?.space).toBe(home));
		const snapshotFn = () =>
			game.requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "world",
					},
				},
			});
		const before = await snapshotFn();
		const captures: string[] = [];
		const confirmations: string[] = [];
		const unregisterFn = owner.registerSceneCaptureFn(
			game,
			Effect.sync(() => {
				const space = game.getViewFn().view.board?.space;
				if (space === undefined) throw Error("No displayed Board.");
				captures.push(space);
				return "data:image/png;base64,dGVzdA==";
			}),
			(space) =>
				Effect.sync(() => {
					expect(game.getViewFn().view.board?.space).toBe(space);
					confirmations.push(space);
				}),
		);
		const result = await Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "read-other",
					type: "board",
					data: {
						space: second,
					},
				},
				{
					id: "still-home",
					type: "screenshot",
				},
				{
					id: "show-a",
					type: "show_space",
					data: {
						space: second,
					},
				},
				{
					id: "capture-a",
					type: "screenshot",
				},
				{
					id: "show-b",
					type: "show_space",
					data: {
						space: home,
					},
				},
				{
					id: "capture-b",
					type: "screenshot",
				},
			]),
		);
		expect(result.status).toBe("success");
		expect(captures).toEqual([
			home,
			second,
			home,
		]);
		expect(confirmations).toEqual([
			second,
			home,
		]);
		expect(result.steps[2]).toMatchObject({
			type: "show_space",
			status: "success",
			result: {
				space: second,
				spaceUid: "second",
			},
		});
		const after = await snapshotFn();
		if (before.value.kind !== "world" || after.value.kind !== "world")
			throw Error("Expected world snapshots.");
		const { previousSpace: _previous, ...afterWorld } = after.value.value;
		const { previousSpace: _beforePrevious, ...beforeWorld } = before.value.value;
		expect(afterWorld).toEqual(beforeWorld);
		expect(SubscriptionRef.getUnsafe(owner.state)).toBe(state);
		expect(SubscriptionRef.getUnsafe(owner.manualMode)).toBe(true);
		const unknown = await Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "unknown",
					type: "show_space",
					data: {
						space: '["global","third"]',
					},
				},
				{
					id: "skip",
					type: "screenshot",
				},
			]),
		);
		expect(unknown.status).toBe("failed");
		expect(unknown.steps[0]).toMatchObject({
			status: "failed",
			error: expect.stringContaining("not initialized"),
		});
		expect(unknown.steps[1]?.status).toBe("skipped");
		expect(await snapshotFn()).toEqual(after);
		unregisterFn();
		owner.registerSceneCaptureFn(game, Effect.die("Capture must not run."), () =>
			Effect.fail(new Error("Canvas retired.")),
		);
		const failed = await Effect.runPromise(
			owner.runCommandsFx(project, [
				{
					id: "render-fails",
					type: "show_space",
					data: {
						space: second,
					},
				},
				{
					id: "skip-capture",
					type: "screenshot",
				},
			]),
		);
		expect(failed.status).toBe("failed");
		expect(failed.steps[0]).toMatchObject({
			type: "show_space",
			status: "failed",
			error: expect.stringContaining("Canvas retired"),
		});
		expect(failed.steps[1]?.status).toBe("skipped");
		expect(game.getStatusFn().currentSpace).toBe(second);
		unobserveFn();
	} finally {
		await Effect.runPromise(owner.shutdownFx);
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
