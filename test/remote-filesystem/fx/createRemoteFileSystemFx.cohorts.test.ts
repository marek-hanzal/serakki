// @vitest-environment jsdom
// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"warms manual save reads and writes from the current save without caching bodies or binding write size",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			const key = {
				packageId: "game",
			};
			expect(yield* saves.readFx(key)).toBeNull();
			expect(fixture.objects.size).toBe(0);
			const manualPath = "game/saves/game/manual.serasave";
			fixture.objects.set(manualPath, {
				bytes: Uint8Array.of(8),
				modifiedAtMs: 1000,
			});
			expect(yield* saves.readFx(key, "manual")).toEqual(Uint8Array.of(8));
			fixture.objects.set(manualPath, {
				bytes: Uint8Array.of(9),
				modifiedAtMs: 2000,
			});
			expect(yield* saves.readFx(key, "manual")).toEqual(Uint8Array.of(9));
			yield* saves.writeFx(key, Uint8Array.of(2), "manual");
			expect(fixture.objects.get(manualPath)?.bytes).toEqual(Uint8Array.of(2));
			const originalUrl = String(fixture.dataFetchFn.mock.calls.at(-1)?.[0]);
			expect(new URL(originalUrl).pathname).toBe(
				"/user-files/alice/game/saves/game/manual.serasave",
			);
			yield* saves.writeFx(key, Uint8Array.of(3, 4), "manual");
			expect(fixture.objects.get(manualPath)?.bytes).toEqual(Uint8Array.of(3, 4));
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).toBe(originalUrl);
		}),
);

it.effect("keeps read-warmed writes within their account, package and active document", () =>
	Effect.gen(function* () {
		const alice = yield* createGameGrantFixtureFx();
		const bob = yield* createGameGrantFixtureFx("bob");
		const path = "game/saves/game/current.serasave";
		for (const fixture of [
			alice,
			bob,
		]) {
			yield* fixture.files.readFx(path);
			yield* fixture.files.writeFx(path, Uint8Array.of(1), "application/octet-stream");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
		}
		expect(new URL(String(alice.dataFetchFn.mock.calls[1]?.[0])).pathname).toBe(
			`/user-files/alice/${path}`,
		);
		expect(new URL(String(bob.dataFetchFn.mock.calls[1]?.[0])).pathname).toBe(
			`/user-files/bob/${path}`,
		);
		yield* alice.files.listFx("game/saves/other/");
		expect(alice.signingFetchFn).toHaveBeenCalledTimes(2);
		const successor = yield* createRemoteFileSystemFx(alice.connection, alice.dataFetchFn);
		yield* successor.readFx(path);
		expect(alice.signingFetchFn).toHaveBeenCalledTimes(3);
		alice.retireFn();
		const transfers = alice.dataFetchFn.mock.calls.length;
		expect(
			(yield* Effect.result(
				alice.files.writeFx(path, Uint8Array.of(2), "application/octet-stream"),
			))._tag,
		).toBe("Failure");
		expect(alice.dataFetchFn).toHaveBeenCalledTimes(transfers);
		yield* bob.files.writeFx(path, Uint8Array.of(3), "application/octet-stream");
		expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
	}),
);
