import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";

describe("Renderer lifecycle", () => {
	it("owns the native close-failure listener until its consumer scope closes", async () => {
		const unsubscribeFn = vi.fn();
		const listenerFn = vi.fn();
		const onCloseFailedFn = vi.fn(() => unsubscribeFn);
		const lifecycle = Effect.runSync(
			createRendererLifecycleFx(() => ({
				forceCloseFn: () => undefined,
				requestCloseFn: async () => undefined,
				waitUntilVisibleFn: async () => 0,
				onSystemPauseFn: () => () => undefined,
				onCloseFailedFn,
			})),
		);
		const scope = Effect.runSync(Scope.make());
		await Effect.runPromise(
			Scope.provide(scope)(lifecycle.subscribeCloseFailuresFx(listenerFn)),
		);
		expect(onCloseFailedFn).toHaveBeenCalledWith(listenerFn);
		expect(unsubscribeFn).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(scope, Exit.succeed(undefined)));
		expect(unsubscribeFn).toHaveBeenCalledOnce();
	});

	it("preserves the failing native operation and cause", async () => {
		const causes = {
			forceClose: new Error("force failed"),
			requestClose: new Error("request failed"),
		};
		const readApiFn = vi.fn(() => ({
			onSystemPauseFn: () => () => undefined,
			onCloseFailedFn: () => () => undefined,
			forceCloseFn: () => {
				throw causes.forceClose;
			},
			requestCloseFn: () => Promise.reject(causes.requestClose),
			waitUntilVisibleFn: async () => 0,
		}));
		const lifecycle = Effect.runSync(createRendererLifecycleFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();

		const errors = await Promise.all([
			Effect.runPromise(Effect.flip(lifecycle.forceCloseFx)),
			Effect.runPromise(Effect.flip(lifecycle.requestCloseFx)),
		]);
		expect(errors).toEqual([
			expect.objectContaining({
				_tag: "RendererLifecycleError",
				cause: causes.forceClose,
				operation: "force-close",
			}),
			expect.objectContaining({
				_tag: "RendererLifecycleError",
				cause: causes.requestClose,
				operation: "request-close",
			}),
		]);
	});
});
