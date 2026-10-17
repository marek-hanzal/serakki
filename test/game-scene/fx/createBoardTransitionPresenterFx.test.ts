// @vitest-environment jsdom
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	deferred,
	drainFn,
	harness,
	transition,
} from "~test/game-scene/fx/createBoardTransitionPresenterFx.test/fixture";

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	Reflect.deleteProperty(document, "startViewTransition");
	Reflect.deleteProperty(document, "activeViewTransition");
});

describe("native Board transition ownership", () => {
	it("coalesces destinations at native capture and waits for rendered update plus animation before admission", async () => {
		const scene = harness();
		const render = deferred();
		scene.renderFn.mockReturnValue(render.promise);
		scene.presentFn(transition(1, 1));
		scene.presentFn(transition(2, 2));
		expect(scene.applied).toEqual([]);
		expect(scene.requests).toHaveLength(1);
		expect(scene.blocked).toEqual([
			true,
		]);
		const update = scene.requests[0]!.updateFn();
		expect(scene.applied).toEqual([
			"2:2:board-arrive",
		]);
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.settledFn()).toBe(false);
		render.resolve();
		await update;
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
	});

	it("replaces same-Space Templates again when a reset arrives during native animation", async () => {
		const scene = harness();
		scene.presentFn(transition(1, 0, true));
		await scene.requests[0]!.updateFn();
		scene.presentFn(transition(2, 0, true));
		scene.presentFn(transition(3, 0));
		scene.presenter.refreshFn();
		expect(scene.applied).toEqual([
			"1:0:board-arrive",
		]);
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.requests).toHaveLength(2);
		expect(scene.blocked).toEqual([
			true,
		]);
		await scene.requests[1]!.updateFn();
		scene.requests[1]!.finishFn();
		await drainFn();
		expect(scene.applied).toEqual([
			"1:0:board-arrive",
			"3:0:board-arrive",
		]);
		expect(scene.settledFn()).toBe(true);
	});

	it("hydrates coalesced same-Board commits without replaying hidden feedback or consuming undispatched resets", async () => {
		const scene = harness();
		scene.presentFn(transition(1, 1));
		await scene.requests[0]!.updateFn();
		scene.presentFn(transition(2, 2));
		scene.presentFn(transition(3, 1));
		scene.publishFn(transition(5, 1));
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.applied).toEqual([
			"1:1:board-arrive",
			"3:1:hydrate",
		]);
		scene.presenter.refreshFn();
		expect(scene.applied.at(-1)).toBe("3:1:hydrate");
		scene.presenter.presentFn(transition(4, 1, true));
		expect(scene.requests).toHaveLength(2);
		await scene.requests[1]!.updateFn();
		scene.presenter.presentFn(transition(4, 1, true));
		expect(scene.applied.at(-1)).toBe("5:1:board-arrive");
	});

	it("a router skip still runs the pending update and cannot release an external menu block", async () => {
		const scene = harness();
		scene.presentFn(transition(1, 1));
		Effect.runSync(scene.presenter.setInteractionBlockedFx(true));
		scene.requests[0]!.skipFn();
		await drainFn();
		expect(scene.settledFn()).toBe(false);
		expect(scene.applied).toEqual([]);
		await scene.requests[0]!.updateFn();
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.blocked).toEqual([
			true,
		]);
		Effect.runSync(scene.presenter.setInteractionBlockedFx(false));
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
		expect(scene.failureFn).not.toHaveBeenCalled();
	});

	it("retires a pending callback on close without waiting for native capture", async () => {
		const scene = harness();
		scene.presentFn(transition(1, 1));
		Effect.runSync(scene.presenter.closeFx);
		Effect.runSync(scene.presenter.closeFx);
		await scene.requests[0]!.updateFn();
		await drainFn();
		scene.presentFn(transition(2, 2));
		scene.presenter.refreshFn();
		Effect.runSync(scene.presenter.setInteractionBlockedFx(false));
		expect(scene.applied).toEqual([]);
		expect(scene.renderFn).not.toHaveBeenCalled();
		expect(scene.blocked).toEqual([
			true,
		]);
		expect(scene.settledFn()).toBe(false);
	});

	it("keeps failed native rendering blocked and reports its exact failure", async () => {
		const scene = harness();
		const cause = new Error("render failed");
		scene.renderFn.mockRejectedValue(cause);
		scene.presentFn(transition(1, 1));
		await scene.requests[0]!.updateFn();
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.failureFn).toHaveBeenCalledExactlyOnceWith(cause);
		expect(scene.settledFn()).toBe(false);
		expect(scene.blocked).toEqual([
			true,
		]);
	});

	it("reports a failed coalesced hydrate at native settlement without reopening admission", async () => {
		const scene = harness();
		const cause = new Error("coalesced projection failed");
		scene.presentFn(transition(1, 1));
		await scene.requests[0]!.updateFn();
		scene.presentFn(transition(2, 1));
		scene.applyFn.mockImplementation(() => {
			throw cause;
		});
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.failureFn).toHaveBeenCalledExactlyOnceWith(cause);
		expect(scene.settledFn()).toBe(false);
		expect(scene.blocked).toEqual([
			true,
		]);
	});

	it.each([
		"unavailable",
		"routed",
	] as const)(
		"settles the Board when native animation is %s without superseding a routed transition",
		async (mode) => {
			const scene = harness();
			if (mode === "unavailable") Reflect.deleteProperty(document, "startViewTransition");
			else
				Object.defineProperty(document, "activeViewTransition", {
					configurable: true,
					value: {},
				});
			scene.presentFn(transition(1, 1));
			await drainFn();
			expect(scene.requests).toEqual([]);
			expect(scene.applied).toEqual([
				"1:1:board-arrive",
			]);
			expect(scene.renderFn).toHaveBeenCalledOnce();
			expect(scene.blocked).toEqual([
				true,
				false,
			]);
		},
	);
});
