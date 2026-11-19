// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { createCloseRouterFn } from "./bootstrapRendererControlledCloseFx.test/routerFixture";

beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

it("refuses package replacement throughout native close and publishes the exact terminal route frame", async () => {
	const f = await createCloseRouterFn();
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		await f.router.navigate({
			to: "/desktop/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		expect(f.created).toEqual([
			"A",
		]);
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		expect(f.router.state.location.pathname).toBe("/desktop/game/A/action/exit");
		expect(f.router.state.matches.at(-1)?.status).toBe("success");
		expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBeNull();
		expect(f.saved).toEqual([
			"A",
		]);
		const container = await renderRouter(f.router);
		expect(container.querySelector('[data-ui="GameExitFrame"]')).not.toBeNull();
		vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		await f.readyFn();
		await expect(
			f.rendererRuntime.runPromise(
				Effect.scoped(
					f.owner.acquireLeaseFx({
						packageId: "B",
					}),
				),
			),
		).rejects.toThrow("Native close");
	} finally {
		await f.cleanupFn();
	}
});

it("retains provisional A across a competing B navigation and closes it once", async () => {
	const f = await createCloseRouterFn("provisional");
	const initial = f.router.navigate({
		to: "/desktop/action/load-game/$packageId",
		params: {
			packageId: "A",
		},
	});
	try {
		await Effect.runPromise(Deferred.await(f.creationStarted));
		const close = f.requestFn();
		await Promise.resolve();
		await Promise.resolve();
		const next = f.router.navigate({
			to: "/desktop/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		await next;
		Effect.runSync(Deferred.succeed(f.creationGate, undefined));
		await Effect.runPromise(Deferred.await(f.idleStarted));
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await initial;
		expect(f.created).toEqual([
			"A",
		]);
		expect(f.saved).toEqual([
			"A",
		]);
		expect(f.discarded).toEqual([]);
		expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBeNull();
		expect(f.router.state.location.pathname).toBe("/desktop/game/A/action/exit");
	} finally {
		await f.cleanupFn();
		await initial;
	}
});

it("refuses a Game acquisition arriving while a sessionless native close waits for catalog operations", async () => {
	const f = await createCloseRouterFn("empty");
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		await f.router.navigate({
			to: "/desktop/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		Effect.runSync(Deferred.succeed(f.idleGate, undefined));
		await close;
		await f.readyFn();
		expect(f.created).toEqual([]);
		expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBeNull();
	} finally {
		await f.cleanupFn();
	}
});

it.each([
	{
		operation: "reset",
		settledDuringIdle: false,
	},
	{
		operation: "restore",
		settledDuringIdle: false,
	},
	{
		operation: "reset",
		settledDuringIdle: true,
	},
	{
		operation: "restore",
		settledDuringIdle: true,
	},
] as const)(
	"joins accepted $operation with settledDuringIdle=$settledDuringIdle without a successor",
	async ({ operation, settledDuringIdle }) => {
		const f = await createCloseRouterFn();
		const resource = f.rendererRuntime.runSync(f.owner.currentFx);
		if (!resource) throw new Error("Missing active resource");
		const close = f.requestFn();
		try {
			await Effect.runPromise(Deferred.await(f.idleStarted));
			f.holdDisposalFn();
			const finalizing = f.rendererRuntime.runPromise(
				operation === "reset"
					? f.owner.resetFx({
							resource,
						})
					: f.owner.restoreFx({
							resource,
							slot: "manual",
						}),
			);
			await Effect.runPromise(Deferred.await(f.disposalStarted));
			if (!settledDuringIdle) Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			let closed = false;
			const closing = close.then(() => {
				closed = true;
			});
			await Promise.resolve();
			expect(closed).toBe(false);
			Effect.runSync(Deferred.succeed(f.disposalGate, undefined));
			await finalizing;
			if (settledDuringIdle) {
				expect(closed).toBe(false);
				Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			}
			await closing;
			expect(f.saved).toEqual([]);
			expect(f.discarded).toEqual([
				"A",
			]);
			expect(f.created).toEqual([
				"A",
			]);
			expect(f.restored).toEqual(
				operation === "restore"
					? [
							"A",
						]
					: [],
			);
			expect(f.rendererRuntime.runSync(f.owner.currentFx)).toBeNull();
			expect(f.router.state.location.pathname).toBe("/desktop/game/A/action/exit");
		} finally {
			await f.cleanupFn();
		}
	},
);

it.each([
	"navigation",
	"presentation",
] as const)("rejects superseded terminal %s and releases close admission", async (phase) => {
	const f = await createCloseRouterFn();
	const close = f.requestFn();
	try {
		await Effect.runPromise(Deferred.await(f.idleStarted));
		if (phase === "navigation") {
			const navigate = vi.spyOn(f.router, "navigate").mockResolvedValue(undefined);
			Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			await expect(close).rejects.toThrow("exact terminal Game route");
			navigate.mockRestore();
			expect(f.saved).toEqual([]);
		} else {
			Effect.runSync(Deferred.succeed(f.idleGate, undefined));
			await close;
			await f.router.navigate({
				to: "/desktop/settings/game",
			});
			await expect(f.readyFn()).rejects.toThrow("exact terminal Game route");
			expect(f.saved).toEqual([
				"A",
			]);
		}
		await f.router.navigate({
			to: "/desktop/action/load-game/$packageId",
			params: {
				packageId: "B",
			},
		});
		expect(f.rendererRuntime.runSync(f.owner.currentFx)?.game.directory.packageId).toBe("B");
		expect(f.created).toEqual([
			"A",
			"B",
		]);
	} finally {
		await f.cleanupFn();
	}
});
