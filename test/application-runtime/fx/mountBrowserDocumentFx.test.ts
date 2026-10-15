// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";

it("retains a successful mount through bfcache and closes it once on document discard", async () => {
	const mounted = Effect.runSync(Deferred.make<void>());
	const releasedFn = vi.fn();
	let completed = false;
	const documentLifetime = Effect.runPromise(
		mountBrowserDocumentFx(
			Effect.acquireRelease(Effect.void, () => Effect.sync(releasedFn)).pipe(
				Effect.andThen(Deferred.succeed(mounted, undefined)),
			),
		),
	).then(() => {
		completed = true;
	});
	await Effect.runPromise(Deferred.await(mounted));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: true,
		}),
	);
	await Promise.resolve();
	expect(releasedFn).not.toHaveBeenCalled();
	expect(completed).toBe(false);
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await documentLifetime;
	expect(releasedFn).toHaveBeenCalledTimes(1);
	expect(completed).toBe(true);
});

it("aborts pending mount I/O and joins its admitted cleanup before document completion", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const releaseCleanup = Effect.runSync(Deferred.make<void>());
	const abortedFn = vi.fn();
	const cleanupStartedFn = vi.fn();
	const cleanupFinishedFn = vi.fn();
	let completed = false;
	const documentLifetime = Effect.runPromise(
		mountBrowserDocumentFx(
			Effect.acquireRelease(Effect.void, () =>
				Effect.gen(function* () {
					cleanupStartedFn();
					yield* Deferred.await(releaseCleanup);
					cleanupFinishedFn();
				}),
			).pipe(
				Effect.andThen(
					Effect.promise(
						(signal) =>
							new Promise<void>((resolveFn) => {
								signal.addEventListener(
									"abort",
									() => {
										abortedFn();
										resolveFn();
									},
									{
										once: true,
									},
								);
								Effect.runSync(Deferred.succeed(started, undefined));
							}),
					),
				),
			),
		),
	).then(() => {
		completed = true;
	});
	await Effect.runPromise(Deferred.await(started));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await vi.waitFor(() => expect(cleanupStartedFn).toHaveBeenCalledTimes(1));
	expect(abortedFn).toHaveBeenCalledTimes(1);
	expect(completed).toBe(false);
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await Effect.runPromise(Deferred.succeed(releaseCleanup, undefined));
	await documentLifetime;
	expect(cleanupFinishedFn).toHaveBeenCalledTimes(1);
});

it("closes partially mounted resources and removes pagehide ownership before returning a failure", async () => {
	const error = new Error("Mount failed");
	const releasedFn = vi.fn();
	const removeListener = vi.spyOn(window, "removeEventListener");
	try {
		const exit = await Effect.runPromiseExit(
			mountBrowserDocumentFx(
				Effect.acquireRelease(Effect.void, () => Effect.sync(releasedFn)).pipe(
					Effect.andThen(Effect.fail(error)),
				),
			),
		);
		if (Exit.isSuccess(exit)) throw new Error("Expected mount failure.");
		expect(Cause.squash(exit.cause)).toBe(error);
		expect(releasedFn).toHaveBeenCalledTimes(1);
		expect(removeListener).toHaveBeenCalledWith("pagehide", expect.any(Function));
		window.dispatchEvent(
			new PageTransitionEvent("pagehide", {
				persisted: false,
			}),
		);
		expect(releasedFn).toHaveBeenCalledTimes(1);
	} finally {
		removeListener.mockRestore();
	}
});
