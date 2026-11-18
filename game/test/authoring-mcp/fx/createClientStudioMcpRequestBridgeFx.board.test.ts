import { Cause, Deferred, Effect, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";
import { createFixtureFn } from "./createClientStudioMcpRequestBridgeFx.board.test/fixture";
import { failedCreationProject as project } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";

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
	const fixture = await createFixtureFn();
	try {
		const before = SubscriptionRef.getUnsafe(fixture.owner.state);
		if (before.type !== "ready") throw new Error("Board unavailable.");
		const setModeFn = before.resource.game.setSimulationModeFn;
		vi.spyOn(before.resource.game, "setSimulationModeFn").mockImplementation((mode) =>
			Effect.runPromise(
				Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
			).then(() => setModeFn(mode)),
		);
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

it("reports cancelled Space confirmation as unknown execution and never captures its tail", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const fixture = await createFixtureFn();
	try {
		const before = SubscriptionRef.getUnsafe(fixture.owner.state);
		if (before.type !== "ready") throw Error("Board unavailable.");
		const game = before.resource.game;
		await Effect.runPromise(fixture.owner.setModeFx("manual", game));
		fixture.owner.registerSceneCaptureFn(
			game,
			Effect.die("Cancelled navigation must not capture."),
			() => Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never)),
		);
		fixture.requestFn({
			kind: "board",
			id: "cancel-show",
			projectId: project.projectId,
			commands: [
				{
					id: "show",
					type: "show_space",
					data: {
						space: game.getStatusFn().currentSpace,
					},
				},
				{
					id: "tail",
					type: "screenshot",
				},
			],
		});
		await Effect.runPromise(Deferred.await(entered));
		expect(fixture.respondRequestFn).not.toHaveBeenCalled();
		fixture.cancelFn("cancel-show");
		await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledOnce());
		expect(fixture.respondRequestFn).toHaveBeenCalledWith({
			id: "cancel-show",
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
		expect(SubscriptionRef.getUnsafe(fixture.owner.state)).toBe(before);
	} finally {
		await fixture.closeFn();
	}
});
