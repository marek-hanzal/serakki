import { Context, Deferred, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const Host = Context.Service<string>("RendererRuntime.commands-test.host");

it("joins Atom interruption, accepted writes and mixed proxy fibers before retiring Atom scopes and host services, and rejects cached commands after disposal", async () => {
	const events: string[] = [];
	const interruptStarted = Deferred.makeUnsafe<void>();
	const interruptFinalizing = Deferred.makeUnsafe<void>();
	const interruptRelease = Deferred.makeUnsafe<void>();
	const writeStarted = Deferred.makeUnsafe<void>();
	const writeRelease = Deferred.makeUnsafe<void>();
	const proxyRetired = Deferred.makeUnsafe<void>();
	const mixedStarted = Deferred.makeUnsafe<void>();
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

	const retainedAtom = RendererCommandRuntime.atom(
		Effect.gen(function* () {
			yield* Host;
			yield* Effect.acquireRelease(Effect.void, () =>
				Effect.sync(() => {
					events.push("Atom scope released");
				}),
			);
			return "retained";
		}),
	);
	RendererAtomRegistry.mount(retainedAtom);
	expect(
		await Effect.runPromise(AtomRegistry.getResult(RendererAtomRegistry, retainedAtom)),
	).toBe("retained");
	expect(events).toEqual([]);

	const interruptible = RendererCommandRuntime.fn(() =>
		Effect.gen(function* () {
			expect(yield* Host).toBe("selected");
			yield* Effect.acquireRelease(Effect.void, () =>
				Effect.sync(() => {
					events.push("command scope released");
				}),
			);
			yield* Deferred.succeed(interruptStarted, undefined);
			yield* Effect.never;
		}).pipe(
			Effect.ensuring(
				Effect.gen(function* () {
					yield* Deferred.succeed(interruptFinalizing, undefined);
					yield* Deferred.await(interruptRelease);
					events.push("interrupted command finalized");
				}),
			),
		),
	);
	const write = RendererCommandRuntime.fn(() =>
		Effect.gen(function* () {
			yield* Host;
			yield* Deferred.succeed(writeStarted, undefined);
			yield* Deferred.await(writeRelease);
			events.push("accepted write settled");
		}).pipe(Effect.uninterruptible),
	);
	RendererRuntime.runFork(
		Effect.never.pipe(Effect.ensuring(Deferred.succeed(proxyRetired, undefined))),
	);
	const mixed = RendererCommandRuntime.fn(() =>
		Effect.gen(function* () {
			yield* Deferred.succeed(mixedStarted, undefined);
			yield* Deferred.await(proxyRetired);
			events.push("mixed command settled");
		}).pipe(Effect.uninterruptible),
	);
	for (const atom of [
		interruptible,
		write,
		mixed,
	]) {
		RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, undefined);
	}
	await Effect.runPromise(
		Effect.all([
			Deferred.await(interruptStarted),
			Deferred.await(writeStarted),
			Deferred.await(mixedStarted),
		]),
	);
	let firstDone = false;
	let secondDone = false;
	const first = RendererRuntime.dispose().then(() => {
		firstDone = true;
	});
	const second = RendererRuntime.dispose().then(() => {
		secondDone = true;
	});
	try {
		await Effect.runPromise(Deferred.await(interruptFinalizing));
		expect(events).not.toContain("host released");
		expect(firstDone).toBe(false);
		expect(secondDone).toBe(false);
		Effect.runSync(Deferred.succeed(interruptRelease, undefined));
		await Effect.runPromise(Deferred.await(proxyRetired));
		expect(events).not.toContain("host released");
		Effect.runSync(Deferred.succeed(writeRelease, undefined));
		await Promise.all([
			first,
			second,
		]);
		expect(events.at(-1)).toBe("host released");
		for (const event of [
			"Atom scope released",
			"command scope released",
			"interrupted command finalized",
			"accepted write settled",
			"mixed command settled",
		]) {
			expect(events).toContain(event);
		}
		let executed = 0;
		const cachedCommand = RendererCommandRuntime.fn(() =>
			Effect.sync(() => {
				executed += 1;
			}).pipe(Effect.uninterruptible),
		);
		RendererAtomRegistry.mount(cachedCommand);
		RendererAtomRegistry.set(cachedCommand, undefined);
		const rejected = await Effect.runPromiseExit(
			AtomRegistry.getResult(RendererAtomRegistry, cachedCommand),
		);
		expect(rejected._tag).toBe("Failure");
		expect(executed).toBe(0);
		const cachedAtom = RendererCommandRuntime.atom(
			Effect.sync(() => {
				executed += 1;
			}).pipe(Effect.uninterruptible),
		);
		RendererAtomRegistry.mount(cachedAtom);
		expect(
			(await Effect.runPromiseExit(AtomRegistry.getResult(RendererAtomRegistry, cachedAtom)))
				._tag,
		).toBe("Failure");
		expect(executed).toBe(0);
	} finally {
		Effect.runSync(Deferred.succeed(interruptRelease, undefined));
		Effect.runSync(Deferred.succeed(writeRelease, undefined));
		await Promise.all([
			first,
			second,
		]);
		RendererAtomRegistry.dispose();
	}
});
