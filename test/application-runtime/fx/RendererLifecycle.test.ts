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
});
