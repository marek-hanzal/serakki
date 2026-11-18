import { Context, Deferred, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const Host = Context.Service<string>("RendererRuntime.command-scope-test.host");

it("joins asynchronous Atom scope cleanup already started by registry disposal before releasing borrowed host services", async () => {
	const cleanupStarted = Deferred.makeUnsafe<void>();
	const cleanupRelease = Deferred.makeUnsafe<void>();
	const events: string[] = [];
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				Host,
				Effect.acquireRelease(Effect.succeed("selected"), () =>
					Effect.sync(() => {
						events.push("host released");
					}),
				),
			),
		),
	);
	const atom = RendererCommandRuntime.atom(
		Effect.gen(function* () {
			yield* Host;
			yield* Effect.acquireRelease(Effect.void, () =>
				Effect.gen(function* () {
					yield* Deferred.succeed(cleanupStarted, undefined);
					yield* Deferred.await(cleanupRelease);
					events.push("Atom scope released");
				}),
			);
			return "ready";
		}),
	);
	RendererAtomRegistry.mount(atom);
	expect(await Effect.runPromise(AtomRegistry.getResult(RendererAtomRegistry, atom))).toBe(
		"ready",
	);
	RendererAtomRegistry.dispose();
	await Effect.runPromise(Deferred.await(cleanupStarted));
	let disposed = false;
	const disposal = RendererRuntime.dispose().then(() => {
		disposed = true;
	});
	try {
		await Effect.runPromise(Effect.yieldNow);
		expect(events).toEqual([]);
		expect(disposed).toBe(false);
		Effect.runSync(Deferred.succeed(cleanupRelease, undefined));
		await disposal;
		expect(events).toEqual([
			"Atom scope released",
			"host released",
		]);
	} finally {
		Effect.runSync(Deferred.succeed(cleanupRelease, undefined));
		await disposal;
	}
});
