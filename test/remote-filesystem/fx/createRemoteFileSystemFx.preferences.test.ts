// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

const path = "game/preferences.json";

it.effect(
	"loads the shared snapshot once, warms its PUT and renews only transport access before expiry",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const preferences = yield* createRemotePreferencesFx({
				fileSystem: fixture.files,
				readyFx: fixture.connection.readyFx,
			});
			yield* preferences.soundPreferences.readFx;
			yield* preferences.cheatPreferences.readFx;
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual([
				{
					action: "read",
					path,
				},
				{
					action: "write",
					path,
					contentType: "application/json",
				},
			]);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(1);
			yield* preferences.soundPreferences.writeVolumeFx("music", 25);
			yield* preferences.cheatPreferences.writeFx(true);
			yield* preferences.appearancePreferences.writeAccentFx("amber");
			yield* preferences.launcherPreferences.writeLastPackageIdFx("game");
			expect((yield* preferences.soundPreferences.readFx).music).toBe(25);
			expect(yield* preferences.cheatPreferences.readFx).toBe(true);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(1_000);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn.mock.calls.map(([, init]) => init?.method)).toEqual([
				"GET",
				"PUT",
			]);
			const originalUrl = String(fixture.dataFetchFn.mock.calls[1]?.[0]);
			yield* TestClock.adjust(3_481_000);
			yield* preferences.soundPreferences.writeVolumeFx("sfx", 50);
			yield* TestClock.adjust(1_000);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).not.toBe(originalUrl);
			expect((yield* preferences.soundPreferences.readFx).music).toBe(25);
			expect(yield* preferences.cheatPreferences.readFx).toBe(true);
			expect(
				fixture.dataFetchFn.mock.calls.filter(([, init]) => init?.method === "GET"),
			).toHaveLength(1);
		}),
);

it.effect("keeps the snapshot and warmed grants within the admitted account document", () =>
	Effect.gen(function* () {
		const alice = yield* createGameGrantFixtureFx();
		const bob = yield* createGameGrantFixtureFx("bob");
		const first = yield* createRemotePreferencesFx({
			fileSystem: alice.files,
			readyFx: alice.connection.readyFx,
		});
		const second = yield* createRemotePreferencesFx({
			fileSystem: bob.files,
			readyFx: bob.connection.readyFx,
		});
		yield* first.cheatPreferences.writeFx(true);
		expect(yield* second.cheatPreferences.readFx).toBe(false);
		yield* second.soundPreferences.writeVolumeFx("music", 37);
		yield* TestClock.adjust(1_000);
		expect(alice.signingFetchFn).toHaveBeenCalledTimes(1);
		expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
		for (const [url] of alice.dataFetchFn.mock.calls)
			expect(new URL(String(url)).pathname).toBe(`/user-files/alice/${path}`);
		for (const [url] of bob.dataFetchFn.mock.calls)
			expect(new URL(String(url)).pathname).toBe(`/user-files/bob/${path}`);
		alice.retireFn();
		expect((yield* Effect.result(first.cheatPreferences.readFx))._tag).toBe("Failure");
		expect((yield* Effect.result(first.cheatPreferences.writeFx(false)))._tag).toBe("Failure");
		expect(alice.dataFetchFn).toHaveBeenCalledTimes(2);
		expect(yield* second.cheatPreferences.readFx).toBe(false);
	}),
);

it.effect(
	"does not retain a failed initial signing batch or upload before successful admission",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const preferences = yield* createRemotePreferencesFx({
				fileSystem: fixture.files,
			});
			fixture.signingFetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
			expect((yield* Effect.result(preferences.cheatPreferences.writeFx(true)))._tag).toBe(
				"Failure",
			);
			expect(fixture.dataFetchFn).not.toHaveBeenCalled();
			yield* preferences.cheatPreferences.writeFx(true);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(yield* preferences.cheatPreferences.readFx).toBe(true);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(1_000);
			expect(fixture.dataFetchFn.mock.calls.map(([, init]) => init?.method)).toEqual([
				"GET",
				"PUT",
			]);
		}),
);
