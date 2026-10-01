import { Cause, Context, Effect, Exit, Fiber, Layer, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererHostAlreadyInstalledError } from "~/application-runtime/error/RendererHostAlreadyInstalledError";
import { RendererHostUnavailableError } from "~/application-runtime/error/RendererHostUnavailableError";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const HostValue = Context.Service<{
	readonly value: string;
}>("RendererRuntime.host-test.value");
const AbsentValue = Context.Service<string>("RendererRuntime.host-test.absent");
const commandAtom = RendererCommandRuntime.fn(() =>
	Effect.gen(function* () {
		const value = yield* HostValue;
		const registry = yield* AtomRegistry.AtomRegistry;
		const scope = yield* Effect.scope;
		return {
			value,
			registry,
			scope,
		};
	}),
);

it("admits one partial host after module construction and preserves its exact services, command Scope and supervised fibers", async () => {
	const beforeInstall = await Effect.runPromiseExit(RendererRuntime.contextEffect);
	if (!Exit.isFailure(beforeInstall)) throw new Error("An uninstalled host was available");
	expect(Cause.squash(beforeInstall.cause)).toBeInstanceOf(RendererHostUnavailableError);
	await expect(RendererRuntime.dispose()).rejects.toThrow("renderer host has not been installed");
	for (const exit of [
		RendererRuntime.runSyncExit(Effect.void),
		await RendererRuntime.runPromiseExit(Effect.void),
	]) {
		if (!Exit.isFailure(exit)) throw new Error("An Exit runner admitted an uninstalled host");
		expect(Cause.squash(exit.cause)).toBeInstanceOf(RendererHostUnavailableError);
	}
	await expect(RendererRuntime.runPromise(Effect.succeed("unavailable"))).rejects.toThrow(
		"renderer host has not been installed",
	);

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
	const processScope = RendererRuntime.scope;
	expect(RendererRuntime.runSync(HostValue)).toBe(value);
	expect(acquired).toBe(1);
	const context = await Effect.runPromise(RendererRuntime.contextEffect);
	expect(Context.get(context, HostValue)).toBe(value);
	expect(Option.isNone(Context.getOption(context, AbsentValue))).toBe(true);
	const absent = await RendererRuntime.runPromiseExit(AbsentValue);
	if (!Exit.isFailure(absent)) throw new Error("An absent capability was silently provided");
	expect(Cause.squash(absent.cause)).toBeInstanceOf(Error);
	expect(String(Cause.squash(absent.cause))).toContain("Service not found");

	const denied = Effect.runSyncExit(
		RendererRuntime.installFx(
			Layer.succeed(HostValue, {
				value: "replacement",
			}),
		),
	);
	if (!Exit.isFailure(denied)) throw new Error("A running host was replaced");
	const admissionError = Cause.findErrorOption(denied.cause);
	if (Option.isNone(admissionError)) throw new Error("Expected exact host admission failure");
	expect(admissionError.value).toBeInstanceOf(RendererHostAlreadyInstalledError);
	expect(RendererRuntime.scope).toBe(processScope);

	const unmountFn = RendererAtomRegistry.mount(commandAtom);
	RendererAtomRegistry.set(commandAtom, undefined);
	const command = await Effect.runPromise(
		AtomRegistry.getResult(RendererAtomRegistry, commandAtom),
	);
	expect(command.value).toBe(value);
	expect(command.registry).toBe(RendererAtomRegistry);
	expect(command.scope).not.toBe(processScope);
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
	expect(RendererRuntime.scope).toBe(processScope);
	const disposed = await RendererRuntime.runPromiseExit(HostValue);
	expect(Exit.isFailure(disposed)).toBe(true);
	RendererAtomRegistry.dispose();
});
