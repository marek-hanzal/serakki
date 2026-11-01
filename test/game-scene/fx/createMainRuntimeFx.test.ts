// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

import {
	closeControl,
	createFx,
	frames,
	state,
	transition,
	resetSceneMocksFn,
	preparationControl,
	snapshotControl,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const teardownOrder = [
	"submission",
	"transitions",
	"appearance",
	"resize",
	"transition-presenter",
	"reconciler",
	"camera",
	"drag",
	"presentation",
	"drop-presentation",
	"grab",
	"ghosts",
	"background",
	"board-ao",
	"lighting",
	"animator",
	"actors",
	"surface",
	"feedback",
	"driver",
	"application",
];

describe("main scene ownership", () => {
	it("admits one replay clock epoch and preserves every receipt while Background preparation is cold", async () => {
		snapshotControl.current = {
			...transition,
			runtime: {
				...transition.runtime,
				time: 1439.9625,
			},
		};
		const epoch = {
			...transition,
			sequence: 1,
			previousRuntime: snapshotControl.current.runtime,
			simulationElapsedMs: 100,
			runtime: {
				...transition.runtime,
				time: 0,
			},
		};
		preparationControl.beforeLightingFn = () => {
			snapshotControl.current = epoch;
		};
		const ready = Effect.runSync(Deferred.make<void>());
		preparationControl.backgroundFx = Deferred.await(ready);
		const pending = Effect.runFork(createFx());
		await vi.waitFor(() =>
			expect(preparationControl.initialLightingFn).toHaveBeenCalledWith(0),
		);
		const next = {
			...epoch,
			sequence: 2,
			previousRuntime: epoch.runtime,
			runtime: {
				...epoch.runtime,
				time: 0.0375,
			},
		};
		const latest = {
			...next,
			sequence: 3,
			previousRuntime: next.runtime,
			simulationElapsedMs: 6400,
			runtime: {
				...next.runtime,
				time: 2.4375,
			},
		};
		snapshotControl.current = next;
		state.transitionFn(next);
		snapshotControl.current = latest;
		state.transitionFn(latest);
		Effect.runSync(Deferred.succeed(ready, undefined));
		const runtime = await Effect.runPromise(Fiber.join(pending));
		expect(preparationControl.setLightingTimeFn).toHaveBeenCalledWith(2.4375, 6500);
		expect(preparationControl.setLightingTimeFn).toHaveBeenCalledTimes(1);
		expect(preparationControl.initialPresenterFn).toHaveBeenCalledWith(latest);
		await Effect.runPromise(runtime.closeFx);
	});

	it("waits for every cold Board face then flushes its exact owned frame without browser frames", async () => {
		const first = createDragActor(createItem("first-cold-face", 0));
		const second = createDragActor(createItem("second-cold-face", 1));
		for (const actor of [
			first,
			second,
		]) {
			actor.currentVisual.textureState = "loading";
			state.actors.set(actor.instanceId, actor);
		}
		const browserFrame = vi.spyOn(window, "requestAnimationFrame");
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		expect(state.flush).not.toHaveBeenCalled();
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: first.currentVisual,
			}),
		);
		await Promise.resolve();
		expect(state.flush).not.toHaveBeenCalled();
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: second.currentVisual,
			}),
		);
		await rendered;
		expect(state.flush).toHaveBeenCalledOnce();
		expect(browserFrame).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.closeFx);
	});
	it.each([
		"cancel",
	] as const)("rejects %s of a cold face without acknowledging a Board render", async (kind) => {
		const actor = createDragActor(createItem("unavailable-face", 0));
		actor.currentVisual.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		Effect.runSync(
			runVisualReadinessFx({
				kind,
				visual: actor.currentVisual,
			}),
		);
		await expect(rendered).rejects.toThrow("The Board artwork is unavailable.");
		expect(state.flush).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.closeFx);
	});
	it("does not flush a retired scene when its cold face becomes ready after close", async () => {
		const actor = createDragActor(createItem("late-face", 0));
		actor.currentVisual.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		await Effect.runPromise(runtime.closeFx);
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: actor.currentVisual,
			}),
		);
		await rendered;
		expect(state.flush).not.toHaveBeenCalled();
	});
	it("does not repaint outgoing contents from resize or appearance callbacks", async () => {
		const runtime = await Effect.runPromise(createFx());
		vi.clearAllMocks();
		state.boardSettled = false;
		state.resizeFn();
		state.appearanceFn();
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.hydrate).not.toHaveBeenCalled();
		expect(state.refreshVisuals).not.toHaveBeenCalled();
		state.boardSettled = true;
		state.resizeFn();
		state.appearanceFn();
		expect(state.hydrate).toHaveBeenCalledOnce();
		expect(state.refreshVisuals).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("joins interrupted and concurrent close callers before destroying the application, while route textures survive", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				const closer = yield* Effect.forkChild(runtime.closeFx);
				yield* Deferred.await(entered);
				const dropAdmissionClosed = state.closed.includes("submission");
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(closer));
				const joined = yield* Effect.forkChild(runtime.closeFx);
				yield* Effect.yieldNow;
				expect(state.closed).toEqual(teardownOrder.slice(0, 5));
				expect(closer.pollUnsafe()).toBeUndefined();
				expect(joined.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(joined);
				expect(dropAdmissionClosed).toBe(true);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
				yield* runtime.closeFx;
				expect(state.closed).toEqual(teardownOrder);
			}),
		);
	});
	it("shares the exact failed close settlement after attempting every owner in dependency order", async () => {
		const reconcilerDefect = new Error("reconciler close");
		const actorDefect = new Error("actor close");
		const firstCause = Cause.combine(Cause.die(reconcilerDefect), Cause.interrupt(91));
		const secondCause = Cause.die(actorDefect);
		closeControl.failures.set("reconciler", firstCause);
		closeControl.failures.set("actors", secondCause);
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				const first = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Deferred.await(entered);
				const second = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Effect.yieldNow;
				expect(second.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				const firstExit = yield* Fiber.join(first);
				const secondExit = yield* Fiber.join(second);
				const repeatedExit = yield* Effect.exit(runtime.closeFx);
				for (const exit of [
					firstExit,
					secondExit,
					repeatedExit,
				]) {
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit)) {
						expect(exit.cause.reasons).toMatchObject([
							{
								_tag: "Die",
								defect: reconcilerDefect,
							},
							{
								_tag: "Interrupt",
								fiberId: 91,
							},
							{
								_tag: "Die",
								defect: actorDefect,
							},
						]);
						const defects = exit.cause.reasons.filter(Cause.isDieReason);
						expect(defects[0]?.defect).toBe(reconcilerDefect);
						expect(defects[1]?.defect).toBe(actorDefect);
					}
				}
				if (Exit.isFailure(firstExit) && Exit.isFailure(repeatedExit))
					expect(repeatedExit.cause).toBe(firstExit.cause);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
			}),
		);
	});
	it("rolls back all admitted owners without replacing the acquisition cause with a cleanup defect", async () => {
		state.failAt = "surface";
		const cleanupDefect = new Error("actor cleanup");
		const cleanupCause = Cause.die(cleanupDefect);
		closeControl.failures.set("actors", cleanupCause);
		const result = await Effect.runPromiseExit(createFx());
		expect(Exit.isFailure(result)).toBe(true);
		expect(state.closed).toEqual([
			"feedback",
			"animator",
			"driver",
			"actors",
			"application",
		]);
		if (Exit.isFailure(result)) {
			expect(result.cause.reasons).toMatchObject([
				{
					_tag: "Fail",
					error: state.failure,
				},
				{
					_tag: "Die",
					defect: cleanupDefect,
				},
			]);
			expect(result.cause.reasons.find(Cause.isFailReason)?.error).toBe(state.failure);
			expect(result.cause.reasons.find(Cause.isDieReason)?.defect).toBe(cleanupDefect);
		}
	});
	it("keeps actors before parent layers on later initialization failure and suppresses late native callbacks", async () => {
		state.failAt = "reconciler";
		await Effect.runPromiseExit(createFx());
		expect(state.closed).toEqual([
			"submission",
			"transitions",
			...teardownOrder.slice(6),
		]);
		state.failAt = "";
		state.closed = [];
		const runtime = await Effect.runPromise(createFx());
		expect(state.identities[0]).toBe(frames);
		const identities = state.identities.slice(-4);
		for (const [index, name] of [
			"actors",
			"animator",
			"surface",
			"presentation",
		].entries()) {
			expect(identities[index]).toBe(state.owners.get(name));
		}
		await Effect.runPromise(runtime.closeFx);
		vi.clearAllMocks();
		state.resizeFn();
		state.appearanceFn();
		state.transitionFn(transition);
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.refreshVisuals).not.toHaveBeenCalled();
		expect(state.present).not.toHaveBeenCalled();
	});
});
