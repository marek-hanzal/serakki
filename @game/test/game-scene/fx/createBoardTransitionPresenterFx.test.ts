// @vitest-environment jsdom
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	deferred,
	drainFn,
	harness,
	readyHarness,
	transition,
	rooms,
} from "~test/game-scene/fx/createBoardTransitionPresenterFx.test/fixture";

afterEach(() => {
	vi.restoreAllMocks();
	Reflect.deleteProperty(document, "activeViewTransition");
});

describe("Board fade and readiness ownership", () => {
	it("keeps initial admission paused and retargets artwork arriving during the first reveal", async () => {
		const scene = harness(true);
		const incoming = deferred();
		scene.renderFn.mockReturnValueOnce(incoming.promise);
		await drainFn();
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.requests).toHaveLength(0);
		expect(scene.settledFn()).toBe(false);
		incoming.resolve();
		await drainFn();
		expect(scene.requests).toHaveLength(1);
		const lateArtwork = deferred();
		scene.renderFn.mockReturnValueOnce(lateArtwork.promise);
		scene.presentFn({
			...scene.readLatestFn(),
			publicationId: 1,
			throughSequence: 1,
		});
		await drainFn();
		expect(scene.requests[0]!.cancelFn).toHaveBeenCalledOnce();
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.loading).not.toContain(false);
		expect(scene.requests).toHaveLength(1);
		lateArtwork.resolve();
		await drainFn();
		expect(scene.requests).toHaveLength(2);
		scene.requests[1]!.finishFn();
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.loading.at(-1)).toBe(false);
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("fades before cold work, coalesces hidden destinations and reveals only rendered artwork", async () => {
		const scene = await readyHarness();
		const obsolete = deferred();
		const incoming = deferred();
		scene.renderFn.mockReturnValueOnce(obsolete.promise).mockReturnValueOnce(incoming.promise);
		scene.presentFn(transition(1, rooms.remote));
		expect(scene.host.dataset.uiBoardTransition).toBe("true");
		await drainFn();
		scene.presentFn(transition(2, rooms.room2));
		expect(scene.applied).toEqual([]);
		expect(scene.renderFn).not.toHaveBeenCalled();
		expect(scene.requests).toHaveLength(1);
		expect(scene.blocked).toEqual([
			true,
		]);
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.applied).toEqual([
			`2:${rooms.room2.id}:board-arrive`,
		]);
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.settledFn()).toBe(false);
		scene.presentFn(transition(3, rooms.room3));
		await drainFn();
		expect(scene.applied).toEqual([
			`2:${rooms.room2.id}:board-arrive`,
			`3:${rooms.room3.id}:board-arrive`,
		]);
		obsolete.reject(new Error("retired artwork"));
		await drainFn();
		expect(scene.failureFn).not.toHaveBeenCalled();
		expect(scene.requests).toHaveLength(1);
		incoming.resolve();
		await drainFn();
		expect(scene.requests).toHaveLength(2);
		expect(scene.settledFn()).toBe(false);
		expect(scene.host.dataset.uiBoardTransition).toBe("true");
		scene.requests[1]!.finishFn();
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.host.style.opacity).toBe("");
		expect(scene.host.dataset.uiBoardTransition).toBeUndefined();
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("replaces the same instance again when a reset arrives during fade-in", async () => {
		const scene = await readyHarness();
		scene.presentFn(transition(1, rooms.home, true));
		await drainFn();
		scene.requests[0]!.finishFn();
		await drainFn();
		scene.presentFn(transition(2, rooms.home, true));
		scene.presentFn(transition(3, rooms.home));
		expect(scene.applied).toEqual([
			`1:${rooms.home.id}:board-arrive`,
		]);
		scene.requests[1]!.finishFn();
		await drainFn();
		expect(scene.requests).toHaveLength(3);
		expect(scene.blocked).toEqual([
			true,
		]);
		scene.requests[2]!.finishFn();
		await drainFn();
		expect(scene.applied).toEqual([
			`1:${rooms.home.id}:board-arrive`,
			`3:${rooms.home.id}:board-arrive`,
		]);
		expect(scene.settledFn()).toBe(true);
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("rechecks artwork after hidden same-epoch hydration and never replays its hints", async () => {
		const scene = await readyHarness();
		const incoming = deferred();
		const hydrated = deferred();
		scene.renderFn.mockReturnValueOnce(incoming.promise).mockReturnValueOnce(hydrated.promise);
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		scene.requests[0]!.finishFn();
		await drainFn();
		scene.presentFn(transition(2, rooms.remote));
		incoming.resolve();
		await drainFn();
		expect(scene.applied).toEqual([
			`1:${rooms.remote.id}:board-arrive`,
			`2:${rooms.remote.id}:hydrate`,
		]);
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.requests).toHaveLength(1);
		hydrated.resolve();
		await drainFn();
		const lateArtwork = deferred();
		scene.renderFn.mockReturnValueOnce(lateArtwork.promise);
		scene.presentFn(transition(3, rooms.remote));
		await drainFn();
		expect(scene.applied.at(-1)).toBe(`3:${rooms.remote.id}:hydrate`);
		expect(scene.requests[1]!.cancelFn).toHaveBeenCalledOnce();
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.requests).toHaveLength(2);
		expect(scene.loading).not.toContain(false);
		lateArtwork.resolve();
		await drainFn();
		scene.requests[2]!.finishFn();
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.loading.at(-1)).toBe(false);
		await Effect.runPromise(scene.presenter.closeFx);
		await drainFn();
	});

	it("finishes a hidden fade without releasing an external menu block or waiting for frames", async () => {
		const scene = await readyHarness();
		const incoming = deferred();
		scene.renderFn.mockReturnValue(incoming.promise);
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		Effect.runSync(scene.presenter.setInteractionBlockedFx(true));
		scene.hideFn();
		await drainFn();
		expect(scene.settledFn()).toBe(false);
		expect(scene.applied).toEqual([
			`1:${rooms.remote.id}:board-arrive`,
		]);
		incoming.resolve();
		await drainFn();
		expect(scene.settledFn()).toBe(true);
		expect(scene.requests).toHaveLength(1);
		expect(scene.blocked).toEqual([
			true,
		]);
		Effect.runSync(scene.presenter.setInteractionBlockedFx(false));
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
		expect(scene.failureFn).not.toHaveBeenCalled();
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("retires pending fades and readiness on close without allowing late reveal", async () => {
		const scene = await readyHarness();
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		await Effect.runPromise(scene.presenter.closeFx);
		await Effect.runPromise(scene.presenter.closeFx);
		await drainFn();
		scene.presentFn(transition(2, rooms.room2));
		Effect.runSync(scene.presenter.setInteractionBlockedFx(false));
		expect(scene.requests[0]!.cancelFn).toHaveBeenCalledOnce();
		expect(scene.applied).toEqual([]);
		expect(scene.renderFn).not.toHaveBeenCalled();
		expect(scene.blocked).toEqual([
			true,
		]);
		expect(scene.settledFn()).toBe(false);
		expect(scene.host.style.opacity).toBe("");
		const preparing = await readyHarness();
		const incoming = deferred();
		preparing.renderFn.mockReturnValue(incoming.promise);
		preparing.presentFn(transition(1, rooms.remote));
		await drainFn();
		preparing.requests[0]!.finishFn();
		await drainFn();
		expect(preparing.host.style.opacity).toBe("0");
		await Effect.runPromise(preparing.presenter.closeFx);
		incoming.resolve();
		await drainFn();
		expect(preparing.requests).toHaveLength(1);
		expect(preparing.host.style.opacity).toBe("");
		expect(preparing.host.dataset.uiBoardTransition).toBeUndefined();
		expect(preparing.failureFn).not.toHaveBeenCalled();
	});

	it("keeps failed current artwork dark and blocked and reports its exact failure", async () => {
		const scene = await readyHarness();
		const cause = new Error("render failed");
		scene.renderFn.mockRejectedValue(cause);
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		scene.requests[0]!.finishFn();
		await drainFn();
		expect(scene.failureFn).toHaveBeenCalledExactlyOnceWith(cause);
		expect(scene.host.style.opacity).toBe("0");
		expect(scene.settledFn()).toBe(false);
		expect(scene.host.dataset.uiBoardTransition).toBeUndefined();
		expect(scene.blocked).toEqual([
			true,
		]);
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("reports a failed coalesced hydrate at fade settlement without reopening admission", async () => {
		const scene = await readyHarness();
		const cause = new Error("coalesced projection failed");
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		scene.requests[0]!.finishFn();
		await drainFn();
		scene.presentFn(transition(2, rooms.remote));
		scene.applyFn.mockImplementation(() => {
			throw cause;
		});
		scene.requests[1]!.finishFn();
		await drainFn();
		expect(scene.failureFn).toHaveBeenCalledExactlyOnceWith(cause);
		expect(scene.settledFn()).toBe(false);
		expect(scene.blocked).toEqual([
			true,
		]);
		await Effect.runPromise(scene.presenter.closeFx);
	});

	it("prepares the Board without superseding an active routed transition", async () => {
		const scene = await readyHarness();
		Object.defineProperty(document, "activeViewTransition", {
			configurable: true,
			value: {},
		});
		scene.presentFn(transition(1, rooms.remote));
		await drainFn();
		await drainFn();
		expect(scene.requests).toEqual([]);
		expect(scene.applied).toEqual([
			`1:${rooms.remote.id}:board-arrive`,
		]);
		expect(scene.renderFn).toHaveBeenCalledOnce();
		expect(scene.blocked).toEqual([
			true,
			false,
		]);
		expect(scene.host.style.opacity).toBe("");
		await Effect.runPromise(scene.presenter.closeFx);
	});
});
