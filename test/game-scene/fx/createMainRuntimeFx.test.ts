// @vitest-environment jsdom
import { Deferred, Effect, Exit, Fiber } from "effect";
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
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const teardownOrder = [
	"transitions",
	"appearance",
	"resize",
	"transition-presenter",
	"reconciler",
	"camera",
	"drag",
	"presentation",
	"submission",
	"drop-presentation",
	"grab",
	"ghosts",
	"animator",
	"actors",
	"surface",
	"feedback",
	"driver",
	"application",
];

describe("main scene ownership", () => {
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
		"fail",
		"cancel",
	] as const)("rejects %s of a cold face without acknowledging a Board render", async (kind) => {
		const actor = createDragActor(createItem("unavailable-face", 0));
		actor.currentVisual.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		Effect.runSync(
			runVisualReadinessFx(
				kind === "fail"
					? {
							kind,
							generation: 0,
							visual: actor.currentVisual,
						}
					: {
							kind,
							visual: actor.currentVisual,
						},
			),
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
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(closer));
				const joined = yield* Effect.forkChild(runtime.closeFx);
				yield* Effect.yieldNow;
				expect(state.closed).toEqual(teardownOrder.slice(0, 4));
				expect(closer.pollUnsafe()).toBeUndefined();
				expect(joined.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(joined);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
				yield* runtime.closeFx;
				expect(state.closed).toEqual(teardownOrder);
			}),
		);
	});
	it("rolls back admitted actors and animator even when surface acquisition fails, retaining the acquisition cause", async () => {
		state.failAt = "surface";
		const result = await Effect.runPromiseExit(createFx());
		expect(Exit.isFailure(result)).toBe(true);
		expect(state.closed).toEqual([
			"feedback",
			"animator",
			"driver",
			"actors",
			"application",
		]);
		if (Exit.isFailure(result))
			expect(result.cause.reasons[0]).toMatchObject({
				error: state.failure,
			});
	});
	it("keeps actors before parent layers on later initialization failure and suppresses late native callbacks", async () => {
		state.failAt = "reconciler";
		await Effect.runPromiseExit(createFx());
		expect(state.closed).toEqual(teardownOrder.slice(5));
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
