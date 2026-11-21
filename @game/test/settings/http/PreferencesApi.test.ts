// long-file: 285 lines; the one renderer preferences client: write settlement order, rejection with interruption, read retirement and FIFO admission, and tutorial acknowledgement share one HTTP fixture.
import { createDataApiTestFn } from "~test/server/serverfn/createDataApiTestFn";
import { createHttpPreferencesFx } from "~/settings/fx/createHttpPreferencesFx";
import { createPlayerPreferencesFx } from "~/settings/fx/createPlayerPreferencesFx";
import type { PreferencesPatch } from "~/settings/type/PreferencesPatch";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import type { BackendConnection } from "~/client/service/BackendConnection";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";

const createConnectionFn = (fetchFn: BackendConnection["fetchFn"]): BackendConnection => ({
	baseUrl: "http://localhost/api",
	readyFx: Effect.void,
	subscribeSessionReplacedFn: () => () => undefined,
	fetchFn,
});

it("settles an interrupted admitted write before a newer change and retires a queued change", async () => {
	const committed: PreferencesPatch<PlayerPreferencesSchema.Type>[] = [];
	const app = createDataApiTestFn({
		preferences: {
			readFx: Effect.succeed(TestPlayerPreferences),
			updateFx: (patch) =>
				Effect.sync(() => {
					committed.push(patch);
				}),
		},
	});
	const entered = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const responses: Promise<Response>[] = [];
	let requests = 0;
	const preferences = await Effect.runPromise(
		createHttpPreferencesFx(
			createConnectionFn((input, init) => {
				const request = new Request(input, init);
				const first = requests++ === 0;
				const response = (async () => {
					if (first) {
						entered.resolve();
						await release.promise;
					}
					return app.fetch(request);
				})();
				responses.push(response);
				return response;
			}),
		),
	);
	try {
		const first = Effect.runFork(
			preferences.updateFx({
				lastPackageId: "older",
			}),
		);
		await entered.promise;
		const interruption = Effect.runPromise(Fiber.interrupt(first));
		const next = Effect.runPromise(
			preferences.updateFx({
				sound: {
					master: 80,
				},
			}),
		);
		const cancelled = Effect.runFork(
			preferences.updateFx({
				cheats: true,
			}),
		);
		await Effect.runPromise(Fiber.interrupt(cancelled));
		await new Promise<void>((resolve) => setImmediate(resolve));
		release.resolve();
		await interruption;
		await next;
		await Promise.all(responses);
		expect(committed).toEqual([
			{
				lastPackageId: "older",
			},
			{
				sound: {
					master: 80,
				},
			},
		]);
		expect(requests).toBe(2);
	} finally {
		release.resolve();
		await Promise.all(responses);
		app.backend.clients.closeFn();
	}
});

it("preserves a write rejection alongside pending interruption and releases the next write", async () => {
	const entered = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const rejection = new Error("Preferences HTTP rejection.");
	let requests = 0;
	const preferences = await Effect.runPromise(
		createHttpPreferencesFx(
			createConnectionFn(async () => {
				if (requests++ === 0) {
					entered.resolve();
					await release.promise;
					throw rejection;
				}
				return Response.json(null);
			}),
		),
	);
	try {
		const first = Effect.runFork(
			preferences.updateFx({
				lastPackageId: "failed",
			}),
		);
		await entered.promise;
		const interruption = Effect.runPromise(Fiber.interrupt(first));
		const next = Effect.runPromise(
			preferences.updateFx({
				lastPackageId: "newer",
			}),
		);
		release.resolve();
		await interruption;
		await next;
		const exit = await Effect.runPromise(Fiber.await(first));
		if (!Exit.isFailure(exit)) throw new Error("Failed write was accepted.");
		expect(Cause.hasInterrupts(exit.cause)).toBe(true);
		expect(exit.cause.reasons.find(Cause.isFailReason)?.error).toBe(rejection);
		expect(requests).toBe(2);
	} finally {
		release.resolve();
	}
});

it("aborts a departed read, then orders a queued read after the admitted write before it", async () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const stopped = Effect.runSync(Deferred.make<void>());
	const pendingFx = Deferred.succeed(entered, undefined).pipe(
		Effect.andThen(Effect.never),
		Effect.ensuring(Deferred.succeed(stopped, undefined)),
	);
	const writes: PreferencesPatch<PlayerPreferencesSchema.Type>[] = [];
	let snapshotReady = false;
	const app = createDataApiTestFn({
		preferences: {
			readFx: Effect.suspend(() =>
				snapshotReady
					? Effect.succeed({
							...TestPlayerPreferences,
							tutorialSeen: writes.at(-1)?.tutorialSeen ?? false,
						})
					: pendingFx,
			),
			updateFx: (patch) =>
				Effect.sync(() => {
					writes.push(patch);
				}),
		},
	});
	const cleanup = new AbortController();
	const requests: Request[] = [];
	const responses: Promise<Response>[] = [];
	const releaseWrite = Promise.withResolvers<void>();
	const writeEntered = Promise.withResolvers<void>();
	let holdNextRequest = false;
	const preferences = await Effect.runPromise(
		createHttpPreferencesFx(
			createConnectionFn((input, init) => {
				const request = new Request(input, init);
				requests.push(request);
				const dispatchFn = () =>
					Promise.resolve(
						app.fetch(
							new Request(request, {
								signal: AbortSignal.any([
									request.signal,
									cleanup.signal,
								]),
							}),
						),
					);
				const response = holdNextRequest
					? releaseWrite.promise.then(dispatchFn)
					: dispatchFn();
				if (holdNextRequest) {
					holdNextRequest = false;
					writeEntered.resolve();
				}
				responses.push(response);
				return response;
			}),
		),
	);
	try {
		const caller = Effect.runFork(preferences.readFx);
		await Effect.runPromise(Deferred.await(entered));
		await Effect.runPromise(Fiber.interrupt(caller));
		const exit = await Effect.runPromise(Fiber.await(caller));
		expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
		expect(requests).toHaveLength(1);
		expect(requests[0].signal.aborted).toBe(true);
		await Effect.runPromise(Deferred.await(stopped));

		snapshotReady = true;
		holdNextRequest = true;
		const automatic = Effect.runPromise(
			preferences.updateFx({
				tutorialSeen: true,
			}),
		);
		await writeEntered.promise;
		const nextSettingsRead = Effect.runPromise(preferences.readFx);
		const manualReset = Effect.runPromise(
			preferences.updateFx({
				tutorialSeen: false,
			}),
		);
		await Effect.runPromise(Effect.yieldNow);
		expect(requests).toHaveLength(2);
		releaseWrite.resolve();
		await Promise.all([
			automatic,
			manualReset,
		]);
		expect((await nextSettingsRead).tutorialSeen).toBe(true);
		expect(writes).toEqual([
			{
				tutorialSeen: true,
			},
			{
				tutorialSeen: false,
			},
		]);
	} finally {
		releaseWrite.resolve();
		cleanup.abort();
		await Promise.all(responses);
		app.backend.clients.closeFn();
	}
});

it("does not overwrite an explicit tutorial reset with an older automatic acknowledgement", async () => {
	const writes: PreferencesPatch<PlayerPreferencesSchema.Type>[] = [];
	const release = Promise.withResolvers<void>();
	const entered = Promise.withResolvers<void>();
	const app = createDataApiTestFn({
		preferences: {
			readFx: Effect.succeed(TestPlayerPreferences),
			updateFx: (patch) =>
				Effect.sync(() => {
					writes.push(patch);
				}),
		},
	});
	const preferences = await Effect.runPromise(
		createHttpPreferencesFx(
			createConnectionFn(async (input, init) => {
				entered.resolve();
				await release.promise;
				return app.fetch(new Request(input, init));
			}),
		).pipe(Effect.flatMap(createPlayerPreferencesFx)),
	);
	const revision = preferences.readTutorialWriteRevisionFn();
	const reset = Effect.runPromise(
		preferences.updateFx({
			tutorialSeen: false,
		}),
	);
	await entered.promise;
	const automatic = Effect.runPromise(preferences.acknowledgeTutorialIfUnchangedFx(revision));
	release.resolve();
	await Promise.all([
		reset,
		automatic,
	]);
	expect(writes).toEqual([
		{
			tutorialSeen: false,
		},
	]);
});
