import { scheduleTask } from "@effect/atom-react";
import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { readRendererLifecycleFx } from "~/application-runtime/fx/readRendererLifecycleFx";

const registries: AtomRegistry.AtomRegistry[] = [];

const createRegistry = () => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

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
	it("resolves the exact Context owner independently of the UI projection", async () => {
		const registry = createRegistry();
		const forceClose = vi.fn();
		const requestClose = vi.fn(() => Promise.resolve());
		const waitUntilVisible = vi.fn(() => Promise.resolve(42));
		const lifecycle = Effect.runSync(
			createRendererLifecycleFx(() => ({
				onSystemPauseFn: () => () => undefined,
				onCloseFailedFn: () => () => undefined,
				forceCloseFn: forceClose,
				requestCloseFn: requestClose,
				waitUntilVisibleFn: waitUntilVisible,
			})),
		);
		const provideRegistry = Effect.provideService(AtomRegistry.AtomRegistry, registry);

		registry.set(RendererLifecycleOwnerAtom, {
			...lifecycle,
			forceCloseFx: Effect.die("UI projection must not own native close."),
		});
		expect(
			await Effect.runPromise(
				readRendererLifecycleFx().pipe(
					provideRegistry,
					Effect.provideService(RendererLifecycle, lifecycle),
				),
			),
		).toBe(lifecycle);
		await Effect.runPromise(lifecycle.forceCloseFx);
		await Effect.runPromise(lifecycle.requestCloseFx);
		expect(await Effect.runPromise(lifecycle.waitUntilVisibleFx)).toBe(42);
		expect(forceClose).toHaveBeenCalledOnce();
		expect(requestClose).toHaveBeenCalledOnce();
		expect(waitUntilVisible).toHaveBeenCalledOnce();
	});

	it("preserves the failing native operation and cause", async () => {
		const causes = {
			forceClose: new Error("force failed"),
			requestClose: new Error("request failed"),
			waitUntilVisible: new Error("visibility failed"),
		};
		const readApiFn = vi.fn(() => ({
			onSystemPauseFn: () => () => undefined,
			onCloseFailedFn: () => () => undefined,
			forceCloseFn: () => {
				throw causes.forceClose;
			},
			requestCloseFn: () => Promise.reject(causes.requestClose),
			waitUntilVisibleFn: () => Promise.reject(causes.waitUntilVisible),
		}));
		const lifecycle = Effect.runSync(createRendererLifecycleFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();

		const errors = await Promise.all([
			Effect.runPromise(Effect.flip(lifecycle.forceCloseFx)),
			Effect.runPromise(Effect.flip(lifecycle.requestCloseFx)),
			Effect.runPromise(Effect.flip(lifecycle.waitUntilVisibleFx)),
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
			expect.objectContaining({
				_tag: "RendererLifecycleError",
				cause: causes.waitUntilVisible,
				operation: "wait-until-visible",
			}),
		]);
	});
});
