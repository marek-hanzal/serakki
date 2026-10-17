// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

const paths = [
	"game/preferences/sound.master.json",
	"game/preferences/sound.music.json",
	"game/preferences/sound.sfx.json",
	"game/preferences/cheats.available.json",
];

it.effect(
	"batches bootstrap preference grants while keeping Bunny values and server expiry live",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const preferences = yield* createRemotePreferencesFx({
				fileSystem: fixture.files,
			});
			yield* preferences.soundPreferences.readFx;
			yield* preferences.cheatPreferences.readFx;
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual(
				paths.map((path) => ({
					action: "read",
					path,
				})),
			);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(4);
			for (const [index, path] of paths.entries())
				fixture.objects.set(path, {
					bytes: new TextEncoder().encode(
						JSON.stringify(index === 3 ? true : 25 + index),
					),
					modifiedAtMs: 0,
				});
			expect(yield* preferences.soundPreferences.readFx).toEqual({
				master: 25,
				music: 26,
				sfx: 27,
			});
			expect(yield* preferences.cheatPreferences.readFx).toBe(true);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(8);
			for (const [input, init] of fixture.dataFetchFn.mock.calls) {
				const url = new URL(String(input));
				expect(url.pathname).toMatch(/^\/user-files\/alice\/game\/preferences\//);
				expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
				expect(init?.cache).toBe("no-store");
			}
			yield* TestClock.adjust(3_479_000);
			yield* fixture.files.readFx(paths[0]);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(2_000);
			yield* preferences.soundPreferences.readFx;
			yield* preferences.cheatPreferences.readFx;
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(13);
			expect(String(fixture.dataFetchFn.mock.calls[9]?.[0])).not.toBe(
				String(fixture.dataFetchFn.mock.calls[0]?.[0]),
			);
		}),
);

it.effect("shares concurrent preference grants only within the admitted account document", () =>
	Effect.gen(function* () {
		const alice = yield* createGameGrantFixtureFx();
		const bob = yield* createGameGrantFixtureFx("bob");
		for (const fixture of [
			alice,
			bob,
		]) {
			yield* Effect.forEach(paths, (path) => fixture.files.readFx(path), {
				concurrency: "unbounded",
			});
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(4);
		}
		for (const [input] of bob.dataFetchFn.mock.calls)
			expect(new URL(String(input)).pathname).toMatch(/^\/user-files\/bob\//);
		alice.retireFn();
		expect((yield* Effect.result(alice.files.readFx(paths[0])))._tag).toBe("Failure");
		expect(alice.dataFetchFn).toHaveBeenCalledTimes(4);
		yield* bob.files.readFx(paths[0]);
		expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
		expect(bob.dataFetchFn).toHaveBeenCalledTimes(5);
	}),
);

it.effect(
	"does not keep a failed preference batch or begin Bunny reads before admission succeeds",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			fixture.signingFetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
			expect((yield* Effect.result(fixture.files.readFx(paths[0])))._tag).toBe("Failure");
			expect(fixture.dataFetchFn).not.toHaveBeenCalled();
			yield* fixture.files.readFx(paths[3]);
			yield* Effect.forEach(paths, (path) => fixture.files.readFx(path));
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(5);
		}),
);
