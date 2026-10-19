// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemoteFileAccessFx } from "~/remote-filesystem/fx/createRemoteFileAccessFx";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"warms exact save reads, writes and inventory on current read without caching data or extending expiry",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			const key = {
				packageId: "game",
			};
			const path = "game/saves/game/current.serasave";
			expect(yield* saves.readFx(key)).toBeNull();
			const requests = RemoteFileRequestSchema.array().parse(
				JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body)),
			);
			expect(requests).toHaveLength(11);
			expect(requests[0]).toEqual({
				action: "read",
				path,
			});
			expect(requests.at(-1)).toEqual({
				action: "list",
				path: "game/saves/game/",
			});
			const writes = requests.filter((request) => request.action === "write");
			expect(writes).toHaveLength(5);
			for (const request of writes)
				expect(request).toMatchObject({
					contentType: "application/octet-stream",
				});
			expect(fixture.objects.size).toBe(0);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn.mock.calls[0]?.[1]?.method).toBe("GET");
			for (const slot of [
				"manual",
				"5-min",
				"30-min",
				"4-hour",
			] as const) {
				const slotPath = `game/saves/game/${slot}.serasave`;
				expect(requests).toContainEqual({
					action: "read",
					path: slotPath,
				});
				fixture.objects.set(slotPath, {
					bytes: Uint8Array.of(8),
					modifiedAtMs: 1000,
				});
				expect(yield* saves.readFx(key, slot)).toEqual(Uint8Array.of(8));
				fixture.objects.set(slotPath, {
					bytes: Uint8Array.of(9),
					modifiedAtMs: 2000,
				});
				expect(yield* saves.readFx(key, slot)).toEqual(Uint8Array.of(9));
				fixture.objects.delete(slotPath);
			}
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			fixture.objects.set(path, {
				bytes: Uint8Array.of(7),
				modifiedAtMs: 1000,
			});
			expect(yield* saves.readFx(key)).toEqual(Uint8Array.of(7));
			expect((yield* saves.listFx(key)).find(({ slot }) => slot === "current")?.savedAt).toBe(
				1000,
			);
			yield* saves.writeFx(key, Uint8Array.of(2), "manual");
			const originalUrl = String(fixture.dataFetchFn.mock.calls.at(-1)?.[0]);
			expect(new URL(originalUrl).pathname).toBe(
				"/user-files/alice/game/saves/game/manual.serasave",
			);
			expect(new URL(originalUrl).searchParams.get("X-Amz-Expires")).toBe("3600");
			yield* saves.writeFx(key, Uint8Array.of(3, 4));
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			for (const slot of [
				"current",
				"5-min",
				"30-min",
				"4-hour",
			])
				expect(fixture.objects.get(`game/saves/game/${slot}.serasave`)?.bytes).toEqual(
					Uint8Array.of(3, 4),
				);
			yield* TestClock.adjust(3_479_000);
			yield* saves.writeFx(key, Uint8Array.of(5), "manual");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).toBe(originalUrl);
			yield* TestClock.adjust(2_000);
			yield* saves.writeFx(key, Uint8Array.of(6), "manual");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).not.toBe(originalUrl);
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

it.effect(
	"does not expand other save reads, nested paths, Editor reads or stat into save writes",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const access = yield* createRemoteFileAccessFx(fixture.connection);
			const requests = RemoteFileRequestSchema.array().parse([
				{
					action: "read",
					path: "game/saves/game/manual.serasave",
				},
				{
					action: "read",
					path: "game/saves/game/nested/current.serasave",
				},
				{
					action: "read",
					path: "editor/projects/game/current.serasave",
				},
				{
					action: "stat",
					path: "game/saves/game/current.serasave",
				},
			]);
			yield* access.signFilesFx(requests);
			expect(JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual(
				requests,
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn).not.toHaveBeenCalled();
		}),
);

it.effect(
	"warms returning-game checkpoints before they become due later in the same grant hour",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			for (const [slot, modifiedAtMs] of [
				[
					"5-min",
					0,
				],
				[
					"30-min",
					-900_000,
				],
				[
					"4-hour",
					-13_500_000,
				],
			] as const)
				fixture.objects.set(`game/saves/game/${slot}.serasave`, {
					bytes: Uint8Array.of(9),
					modifiedAtMs,
				});
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(1),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.objects.get("game/saves/game/30-min.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			expect(fixture.objects.get("game/saves/game/4-hour.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			yield* TestClock.adjust(1_800_000);
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(2, 3),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			for (const slot of [
				"current",
				"5-min",
				"30-min",
				"4-hour",
			])
				expect(fixture.objects.get(`game/saves/game/${slot}.serasave`)?.bytes).toEqual(
					Uint8Array.of(2, 3),
				);
		}),
);
