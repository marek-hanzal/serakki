import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { createHttpSimpleModePreferencesFx } from "~/application-settings/fx/createHttpSimpleModePreferencesFx";
import { createHttpGraphicsPreferencesFx } from "~/application-settings/fx/createHttpGraphicsPreferencesFx";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { createHttpCursorSizePreferencesFx } from "~/application-settings/fx/createHttpCursorSizePreferencesFx";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { createHttpGameOnboardingPreferencesFx } from "~/game-onboarding/fx/createHttpGameOnboardingPreferencesFx";

it("retires all departed preference reads before the next write acquires backend admission", async () => {
	for (const operation of [
		"sound",
		"cursorSize",
		"cheats",
		"accent",
		"lastPlayed",
		"tutorial",
		"simpleMode",
		"graphics",
	] as const) {
		const entered = Effect.runSync(Deferred.make<void>());
		const stopped = Effect.runSync(Deferred.make<void>());
		const pendingFx = Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Effect.never),
			Effect.ensuring(Deferred.succeed(stopped, undefined)),
		);
		const writes: string[] = [];
		let tutorialSnapshotReady = false;
		const app = createDataApiTestFn({
			graphicsPreferences: {
				readFx: pendingFx,
				writeFx: () => Effect.void,
			},
			simpleModePreferences: {
				readFx: pendingFx,
				writeFx: () => Effect.void,
			},
			gameOnboardingPreferences: {
				readWriteRevisionFn: () => 0,
				acknowledgeIfUnchangedFx: () => Effect.void,
				readFx: Effect.suspend(() =>
					tutorialSnapshotReady
						? Effect.succeed(writes.at(-1) === "tutorial:true")
						: pendingFx,
				),
				writeFx: (seen) =>
					Effect.sync(() => {
						writes.push(`tutorial:${seen}`);
					}),
			},
			cursorSizePreferences: {
				readFx: pendingFx,
				writeFx: () => Effect.void,
			},
			soundPreferences: {
				readFx: pendingFx,
				writeVolumeFx: () => Effect.void,
			},
			cheatPreferences: {
				readFx: pendingFx,
				writeFx: () => Effect.void,
			},
			appearancePreferences: {
				readAccentFx: pendingFx,
			},
			launcherPreferences: {
				readLastPackageIdFx: pendingFx,
				writeLastPackageIdFx: (packageId) =>
					Effect.sync(() => {
						writes.push(packageId);
					}),
			},
		});
		const cleanup = new AbortController();
		const requests: Request[] = [];
		const responses: Promise<Response>[] = [];
		const releaseWrite = Promise.withResolvers<void>();
		const writeEntered = Promise.withResolvers<void>();
		let holdNextRequest = false;
		const connection = {
			baseUrl: "http://localhost/api",
			readyFx: Effect.void,
			localEvents: IdleBackendEvents,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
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
			},
		};
		const sound = await Effect.runPromise(createHttpSoundPreferencesFx(connection));
		const cursorSize = await Effect.runPromise(createHttpCursorSizePreferencesFx(connection));
		const cheats = await Effect.runPromise(
			createHttpCheatAvailabilityPreferencesFx(connection),
		);
		const accent = await Effect.runPromise(createHttpAppearanceAccentPreferencesFx(connection));
		const lastPlayed = await Effect.runPromise(createHttpLastPlayedPackageFx(connection));
		const tutorial = await Effect.runPromise(createHttpGameOnboardingPreferencesFx(connection));
		const simpleMode = await Effect.runPromise(createHttpSimpleModePreferencesFx(connection));
		const graphics = await Effect.runPromise(createHttpGraphicsPreferencesFx(connection));
		const reads: Record<typeof operation, Effect.Effect<unknown, unknown>> = {
			sound: sound.readFx,
			cursorSize: cursorSize.readFx,
			cheats: cheats.readFx,
			accent: accent.readFx,
			lastPlayed: lastPlayed.readFx,
			tutorial: tutorial.readFx,
			simpleMode: simpleMode.readFx,
			graphics: graphics.readFx,
		};
		try {
			const caller = Effect.runFork(reads[operation]);
			await Effect.runPromise(Deferred.await(entered));
			await Effect.runPromise(Fiber.interrupt(caller));
			const exit = await Effect.runPromise(Fiber.await(caller));
			expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
			expect(requests).toHaveLength(1);
			expect(requests[0].signal.aborted).toBe(true);
			await Effect.runPromise(Deferred.await(stopped));
			if (operation === "tutorial") {
				tutorialSnapshotReady = true;
				holdNextRequest = true;
				const automatic = Effect.runPromise(tutorial.writeFx(true));
				await writeEntered.promise;
				const nextSettingsRead = Effect.runPromise(tutorial.readFx);
				const manualReset = Effect.runPromise(tutorial.writeFx(false));
				await Effect.runPromise(Effect.yieldNow);
				expect(requests).toHaveLength(2);
				releaseWrite.resolve();
				await Promise.all([
					automatic,
					manualReset,
				]);
				expect(await nextSettingsRead).toBe(true);
				expect(writes).toEqual([
					"tutorial:true",
					"tutorial:false",
				]);
			} else {
				await Effect.runPromise(lastPlayed.writeFx(operation));
				expect(writes).toEqual([
					operation,
				]);
			}
		} finally {
			releaseWrite.resolve();
			cleanup.abort();
			await Promise.all(responses);
			app.backend.clients.closeFn();
		}
	}
});

it("does not overwrite an explicit tutorial reset with an older automatic acknowledgement", async () => {
	const writes: boolean[] = [];
	const release = Promise.withResolvers<void>();
	const entered = Promise.withResolvers<void>();
	const app = createDataApiTestFn({
		gameOnboardingPreferences: {
			readFx: Effect.succeed(false),
			writeFx: (seen) =>
				Effect.sync(() => {
					writes.push(seen);
				}),
			readWriteRevisionFn: () => 0,
			acknowledgeIfUnchangedFx: () => Effect.void,
		},
	});
	const tutorial = await Effect.runPromise(
		createHttpGameOnboardingPreferencesFx({
			baseUrl: "http://localhost/api",
			readyFx: Effect.void,
			localEvents: IdleBackendEvents,
			subscribeSessionReplacedFn: () => () => undefined,
			fetchFn: async (input, init) => {
				entered.resolve();
				await release.promise;
				return app.fetch(new Request(input, init));
			},
		}),
	);
	const revision = tutorial.readWriteRevisionFn();
	const reset = Effect.runPromise(tutorial.writeFx(false));
	await entered.promise;
	const automatic = Effect.runPromise(tutorial.acknowledgeIfUnchangedFx(revision));
	release.resolve();
	await Promise.all([
		reset,
		automatic,
	]);
	expect(writes).toEqual([
		false,
	]);
});
