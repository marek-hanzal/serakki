import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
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
	] as const) {
		const entered = Effect.runSync(Deferred.make<void>());
		const stopped = Effect.runSync(Deferred.make<void>());
		const pendingFx = Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Effect.never),
			Effect.ensuring(Deferred.succeed(stopped, undefined)),
		);
		const writes: string[] = [];
		const app = createDataApiTestFn({
			gameOnboardingPreferences: {
				readFx: pendingFx,
				markSeenFx: Effect.sync(() => {
					writes.push("tutorial");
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
				writeAccentFx: () => Effect.void,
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
		const connection = {
			baseUrl: "http://localhost/api",
			clientId: "client",
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
				const request = new Request(input, init);
				requests.push(request);
				const response = Promise.resolve(
					app.fetch(
						new Request(request, {
							signal: AbortSignal.any([
								request.signal,
								cleanup.signal,
							]),
						}),
					),
				);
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
		const reads: Record<typeof operation, Effect.Effect<unknown, unknown>> = {
			sound: sound.readFx,
			cursorSize: cursorSize.readFx,
			cheats: cheats.readFx,
			accent: accent.readFx,
			lastPlayed: lastPlayed.readFx,
			tutorial: tutorial.readFx,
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
			await Effect.runPromise(
				operation === "tutorial" ? tutorial.markSeenFx : lastPlayed.writeFx(operation),
			);
			expect(writes).toEqual([
				operation,
			]);
		} finally {
			cleanup.abort();
			await Promise.all(responses);
			app.backend.clients.closeFn();
		}
	}
});
