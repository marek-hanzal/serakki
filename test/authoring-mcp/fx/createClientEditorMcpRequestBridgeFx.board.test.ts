import { Cause, Clock, Deferred, Effect, Layer, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "~test/editor-board/fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const createFixtureFn = async (tickClockFx = Clock.currentTimeMillis) => {
	const owner = await Effect.runPromise(
		createEditorBoardGameResourceFx().pipe(
			Effect.provide(
				Layer.mergeAll(
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
					Layer.succeed(ProjectResourceUrls, {
						openSessionFx: Effect.succeed({
							readUrlFn: () => "test:board",
						}),
					}),
					Layer.succeed(TickClockFx, tickClockFx),
				),
			),
		),
	);
	await Effect.runPromise(owner.syncFx(project));
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(() => () => undefined);
	const onRequestCancelFn = vi.fn<EditorMcpRequestTransport["onRequestCancelFn"]>(
		() => () => undefined,
	);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	const causes: Cause.Cause<unknown>[] = [];
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			owner,
			api: {
				onRequestFn,
				onRequestCancelFn,
				respondRequestFn,
			},
			unsavedChanges: {
				requestLeaveFn: async () => true,
			},
			writeAdmission: {
				isNavigationBlockedFn: () => false,
			},
			router: {
				state: {
					status: "idle",
					matches: [
						"/desktop/studio/$projectId",
						"/desktop/studio/$projectId/board",
					].map((routeId) => ({
						routeId,
						params: {
							projectId: project.projectId,
						},
						status: "success",
					})),
				},
				navigate: async () => {
					throw new Error("Board already open.");
				},
			},
			refreshProjectFn: async () => {
				throw new Error("No Refresh expected.");
			},
			runEffectFn: (effect, options) =>
				Effect.runPromise(
					effect.pipe(
						Effect.onError((cause) =>
							Effect.sync(() => {
								causes.push(cause);
							}),
						),
						Effect.provideService(ProjectRepository, {
							...UnusedEditorProjectRepository,
							awaitIdleFx: Effect.die("Unexpected idle wait."),
							createProjectFx: () => Effect.die("Unexpected create."),
							deleteItemFx: () => Effect.die("Unexpected delete."),
							listProjectsFx: Effect.die("Unexpected list."),
							readProjectFx: () => Effect.succeed(project),
							replaceConfigFx: () => Effect.die("Unexpected write."),
							replaceResourceFx: () => Effect.die("Unexpected write."),
							upsertItemFx: () => Effect.die("Unexpected write."),
						}),
					),
					options,
				),
		}),
	);
	const requestFn = onRequestFn.mock.calls[0]?.[0];
	const cancelFn = onRequestCancelFn.mock.calls[0]?.[0];
	if (requestFn === undefined || cancelFn === undefined)
		throw new Error("Missing bridge listeners.");
	return {
		owner,
		causes,
		requestFn,
		cancelFn,
		respondRequestFn,
		closeFn: async () => {
			await Effect.runPromise(bridge.shutdownFx);
			await Effect.runPromise(owner.shutdownFx);
		},
	};
};

it("reports a real Board defect as unknown execution while retaining its exact Cause inside the runtime", async () => {
	const fixture = await createFixtureFn();
	try {
		const before = SubscriptionRef.getUnsafe(fixture.owner.state);
		if (before.type !== "ready") throw new Error("Board unavailable.");
		const cause = Cause.combine(
			Cause.fail(new Error("Capture rejected")),
			Cause.die(new Error("Capture defect")),
		);
		fixture.owner.registerSceneCaptureFn(before.resource.game, Effect.failCause(cause));
		fixture.requestFn({
			kind: "board",
			id: "broken",
			projectId: project.projectId,
			commands: [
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
			],
		});
		await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledOnce());
		expect(fixture.causes).toHaveLength(1);
		expect(fixture.causes[0]?.reasons.map((reason) => reason.toJSON())).toEqual(
			cause.reasons.map((reason) => reason.toJSON()),
		);
		expect(fixture.respondRequestFn).toHaveBeenCalledWith({
			id: "broken",
			result: expect.objectContaining({
				status: "failed",
				steps: [],
				screenshots: [],
				failure: expect.objectContaining({
					code: "execution",
					executionStatus: "unknown",
					cancellation: "not_requested",
				}),
			}),
		});
		expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(true);
		expect(SubscriptionRef.getUnsafe(fixture.owner.state)).toBe(before);
		fixture.requestFn({
			kind: "board",
			id: "recovery",
			projectId: project.projectId,
			commands: [
				{
					id: "runtime",
					type: "runtime",
				},
			],
		});
		await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledTimes(2));
		expect(fixture.respondRequestFn).toHaveBeenLastCalledWith({
			id: "recovery",
			result: expect.objectContaining({
				status: "success",
			}),
		});
	} finally {
		await fixture.closeFn();
	}
});

it("confirms cancellation only after admitted playback settles and never executes its tail", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	let holdRebase = false;
	const fixture = await createFixtureFn(
		Effect.gen(function* () {
			if (holdRebase) {
				holdRebase = false;
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
			}
			return yield* Clock.currentTimeMillis;
		}),
	);
	try {
		const before = SubscriptionRef.getUnsafe(fixture.owner.state);
		holdRebase = true;
		fixture.requestFn({
			kind: "board",
			id: "cancelled",
			projectId: project.projectId,
			commands: [
				{
					id: "settling",
					type: "mode",
					data: {
						mode: "manual",
					},
				},
				{
					id: "must-not-run",
					type: "reset",
				},
			],
		});
		await Effect.runPromise(Deferred.await(entered));
		fixture.cancelFn("cancelled");
		await Effect.runPromise(Effect.yieldNow);
		expect(fixture.respondRequestFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(release, undefined));
		await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledOnce());
		expect(fixture.respondRequestFn).toHaveBeenCalledWith({
			id: "cancelled",
			result: expect.objectContaining({
				status: "failed",
				steps: [],
				failure: expect.objectContaining({
					code: "cancelled",
					executionStatus: "unknown",
					cancellation: "confirmed",
				}),
			}),
		});
		expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(true);
		expect(SubscriptionRef.getUnsafe(fixture.owner.state)).toBe(before);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await fixture.closeFn();
	}
});
