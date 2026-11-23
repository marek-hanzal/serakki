import { Cause, Context, Effect, Exit, Fiber, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";

const HostValue = Context.Service<{
	readonly value: string;
}>("RendererRuntime.host-test.value");
const commandAtom = RendererCommandRuntime.fn(() =>
	Effect.gen(function* () {
		const value = yield* HostValue;
		const registry = yield* AtomRegistry.AtomRegistry;
		return {
			value,
			registry,
		};
	}),
);

it("admits one partial host after module construction and preserves its exact services and supervised fibers", async () => {
	const beforeInstall = await Effect.runPromiseExit(RendererRuntime.contextEffect);
	if (!Exit.isFailure(beforeInstall)) throw new Error("An uninstalled host was available");
	expect(String(Cause.squash(beforeInstall.cause))).toContain("has not been installed");
	await expect(RendererRuntime.dispose()).rejects.toThrow("renderer host has not been installed");

	const value = {
		value: "selected",
	};
	let acquired = 0;
	let released = 0;
	const hostLayer = Layer.effect(
		HostValue,
		Effect.acquireRelease(
			Effect.gen(function* () {
				expect(yield* AtomRegistry.AtomRegistry).toBe(RendererAtomRegistry);
				acquired += 1;
				return value;
			}),
			() =>
				Effect.sync(() => {
					released += 1;
				}),
		),
	);
	Effect.runSync(RendererRuntime.installFx(hostLayer));
	expect(acquired).toBe(0);
	expect(RendererRuntime.runSync(HostValue)).toBe(value);
	expect(acquired).toBe(1);
	const context = await Effect.runPromise(RendererRuntime.contextEffect);
	expect(Context.get(context, HostValue)).toBe(value);

	const denied = Effect.runSyncExit(
		RendererRuntime.installFx(
			Layer.succeed(HostValue, {
				value: "replacement",
			}),
		),
	);
	if (!Exit.isFailure(denied)) throw new Error("A running host was replaced");
	expect(RendererRuntime.runSync(HostValue)).toBe(value);

	const unmountFn = RendererAtomRegistry.mount(commandAtom);
	RendererAtomRegistry.set(commandAtom, undefined);
	const command = await Effect.runPromise(
		AtomRegistry.getResult(RendererAtomRegistry, commandAtom),
	);
	expect(command.value).toBe(value);
	expect(command.registry).toBe(RendererAtomRegistry);
	unmountFn();

	let finalized = false;
	const startedFn = vi.fn();
	const active = RendererRuntime.runFork(
		Effect.never.pipe(
			Effect.ensuring(
				Effect.sync(() => {
					finalized = true;
				}),
			),
		),
		{
			onFiberStart: startedFn,
		},
	);
	expect(startedFn).toHaveBeenCalledWith(active);
	await RendererRuntime.dispose();
	expect(finalized).toBe(true);
	expect(Exit.isFailure(await Effect.runPromise(Fiber.await(active)))).toBe(true);
	expect(released).toBe(1);
	const afterDispose = Effect.runSyncExit(RendererRuntime.installFx(hostLayer));
	if (!Exit.isFailure(afterDispose)) throw new Error("A disposed process accepted a new host");
	const disposed = await RendererRuntime.runPromiseExit(HostValue);
	expect(Exit.isFailure(disposed)).toBe(true);
	RendererAtomRegistry.dispose();
});
