import { Context, Deferred, Effect, Layer } from "effect";
import { expect, it } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const Host = Context.Service<string>("RendererRuntime.command-retirement-test.host");

it("joins accepted Atom commands before document Board retirement while its borrowed host remains available", async () => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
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
	const command = RendererCommandRuntime.fn(() =>
		Effect.gen(function* () {
			expect(yield* Host).toBe("selected");
			yield* Effect.acquireRelease(Effect.void, () =>
				Effect.sync(() => {
					events.push("command resource released");
				}),
			);
			yield* Deferred.succeed(entered, undefined);
			yield* Deferred.await(release);
			events.push("accepted write settled");
		}).pipe(Effect.uninterruptible),
	);
	RendererAtomRegistry.mount(command);
	RendererAtomRegistry.set(command, undefined);
	await Effect.runPromise(Deferred.await(entered));
	const first = Effect.runPromise(
		RendererRuntime.retireCommandsFx.pipe(
			Effect.andThen(
				Effect.sync(() => {
					events.push("Board may retire");
				}),
			),
		),
	);
	const second = Effect.runPromise(RendererRuntime.retireCommandsFx);
	try {
		await Effect.runPromise(Effect.yieldNow);
		expect(events).toEqual([]);
		Effect.runSync(Deferred.succeed(release, undefined));
		await Promise.all([
			first,
			second,
		]);
		expect(events).toEqual([
			"accepted write settled",
			"command resource released",
			"Board may retire",
		]);
		expect(RendererRuntime.runSync(Host)).toBe("selected");
		await RendererRuntime.dispose();
		expect(events.at(-1)).toBe("host released");
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await Promise.all([
			first,
			second,
		]);
		await RendererRuntime.dispose();
		RendererAtomRegistry.dispose();
	}
});
