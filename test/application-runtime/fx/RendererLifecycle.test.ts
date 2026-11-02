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
				readSimulationPauseFn: async () => ({
					revision: 0,
					paused: false,
				}),
				onSimulationPauseFn: () => () => undefined,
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

it("does not overwrite a native pause with an older initial read and retires its listener", async () => {
	let resolveInitialFn: (state: { revision: number; paused: boolean }) => void = () => undefined;
	const initial = new Promise<{
		revision: number;
		paused: boolean;
	}>((resolveFn) => {
		resolveInitialFn = resolveFn;
	});
	let notifyFn: (state: { revision: number; paused: boolean }) => void = () => undefined;
	const unsubscribeFn = vi.fn();
	const lifecycle = Effect.runSync(
		createRendererLifecycleFx(() => ({
			readSimulationPauseFn: () => initial,
			onSimulationPauseFn: (listenerFn) => {
				notifyFn = listenerFn;
				return unsubscribeFn;
			},
			requestCloseFn: async () => undefined,
			waitUntilVisibleFn: async () => 0,
			onSystemPauseFn: () => () => undefined,
			onCloseFailedFn: () => () => undefined,
		})),
	);
	const scope = Effect.runSync(Scope.make());
	const listenerFn = vi.fn();
	const subscribed = Effect.runPromise(
		lifecycle.subscribeSimulationPauseFx(listenerFn).pipe(Scope.provide(scope)),
	);
	notifyFn({
		revision: 1,
		paused: true,
	});
	resolveInitialFn({
		revision: 0,
		paused: false,
	});
	await subscribed;
	expect(listenerFn.mock.calls).toEqual([
		[
			{
				system: true,
				viewport: false,
			},
		],
	]);
	notifyFn({
		revision: 2,
		paused: false,
	});
	expect(listenerFn).toHaveBeenLastCalledWith({
		system: false,
		viewport: false,
	});
	await Effect.runPromise(Scope.close(scope, Exit.void));
	expect(unsubscribeFn).toHaveBeenCalledOnce();
});
