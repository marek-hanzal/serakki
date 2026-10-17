// @vitest-environment jsdom
import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect } from "vitest";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { createRemoteFileAccessFx } from "~/remote-filesystem/fx/createRemoteFileAccessFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"reuses only the exact save inventory and continuation page while leaving listing contents live",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const access = yield* createRemoteFileAccessFx(fixture.connection);
			const request = {
				action: "list",
				path: "game/saves/game/",
			} as const;
			const first = yield* access.signFx(request);
			const page = yield* access.signFx({
				...request,
				continuationToken: "page+/=",
			});
			expect(new URL(page.url).searchParams.get("continuation-token")).toBe("page+/=");
			expect(page.url).not.toBe(first.url);
			expect((yield* access.signFx(request)).url).toBe(first.url);
			expect(
				(yield* access.signFx({
					...request,
					continuationToken: "page+/=",
				})).url,
			).toBe(page.url);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			for (const path of [
				"game/saves/",
				"game/saves/game",
				"game/saves/game/nested/",
				"editor/projects/project-one/image/",
			]) {
				const other = yield* access.signFx({
					action: "list",
					path,
				});
				expect(new URL(other.url).searchParams.get("X-Amz-Expires")).toBe("300");
				yield* access.signFx({
					action: "list",
					path,
				});
			}
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(10);
			const path = "game/saves/game/current.serasave";
			yield* fixture.files.writeFx(path, Uint8Array.of(1));
			expect((yield* fixture.files.listFx(request.path))[0]?.size).toBe(1);
			fixture.objects.set(path, {
				bytes: Uint8Array.of(2, 3),
				modifiedAtMs: 1000,
			});
			expect((yield* fixture.files.listFx(request.path))[0]).toMatchObject({
				size: 2,
				modifiedAtMs: 1000,
			});
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(11);
		}),
);

it.effect(
	"keeps a full hour of repeated save/checkpoint transfers off Neon while reading fresh S3 timestamps",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			const key = {
				packageId: "game",
			};
			yield* saves.writeFx(key, Uint8Array.of(1));
			const initialRequests = fixture.signingFetchFn.mock.calls.length;
			expect(initialRequests).toBe(1);
			for (let step = 1; step <= 11; step += 1) {
				yield* TestClock.adjust(300_000);
				yield* saves.writeFx(key, new Uint8Array(step + 1).fill(step));
			}
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(initialRequests);
			expect(fixture.objects.get("game/saves/game/current.serasave")?.bytes).toEqual(
				new Uint8Array(12).fill(11),
			);
			expect(fixture.objects.get("game/saves/game/5-min.serasave")?.modifiedAtMs).toBe(
				3_300_000,
			);
			expect(fixture.objects.get("game/saves/game/30-min.serasave")?.modifiedAtMs).toBe(
				1_800_000,
			);
			expect(fixture.objects.get("game/saves/game/4-hour.serasave")?.modifiedAtMs).toBe(0);
			expect(
				fixture.dataFetchFn.mock.calls.filter(
					([input]) => new URL(String(input)).searchParams.get("list-type") === "2",
				),
			).toHaveLength(12);
			yield* TestClock.adjust(300_000);
			yield* saves.writeFx(key, Uint8Array.of(99));
			expect(fixture.signingFetchFn.mock.calls.length).toBeGreaterThan(initialRequests);
		}),
);

it.effect(
	"does not retain failed or interrupted signing and aborts its request before another save can acquire",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const path = "game/saves/game/current.serasave";
			fixture.signingFetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 503,
				}),
			);
			expect((yield* Effect.result(fixture.files.writeFx(path, Uint8Array.of(1))))._tag).toBe(
				"Failure",
			);
			const started = yield* Deferred.make<void>();
			let signal: AbortSignal | null | undefined;
			fixture.signingFetchFn.mockImplementationOnce(async (_input, init) => {
				signal = init?.signal;
				await Effect.runPromise(Deferred.succeed(started, undefined));
				return await new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener(
						"abort",
						() => reject(new Error("Aborted grant.")),
						{
							once: true,
						},
					);
				});
			});
			const pending = yield* fixture.files
				.writeFx(path, Uint8Array.of(2))
				.pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* Fiber.interrupt(pending);
			expect(signal?.aborted).toBe(true);
			expect(fixture.dataFetchFn).not.toHaveBeenCalled();
			yield* fixture.files.writeFx(path, Uint8Array.of(3));
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(3);
			expect(fixture.objects.get(path)?.bytes).toEqual(Uint8Array.of(3));
		}),
);

it.effect(
	"pairs mixed cached and fresh batch grants and keeps Editor writes size-bound and uncached",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const game = {
				path: "game/preferences/sound.music.json",
				contentType: "application/json",
				bytes: Uint8Array.of(1),
			};
			const editor = {
				path: "editor/projects/a/game.json",
				contentType: "application/json",
				bytes: Uint8Array.of(2, 3),
			};
			yield* fixture.files.writeFx(game.path, game.bytes, game.contentType);
			yield* fixture.files.writeFilesFx([
				editor,
				{
					...game,
					bytes: Uint8Array.of(4, 5, 6),
				},
			]);
			const requests = fixture.signingFetchFn.mock.calls.map(([, init]) =>
				JSON.parse(String(init?.body)),
			);
			expect(requests).toHaveLength(2);
			expect(
				[
					requests[1],
				].flat(),
			).toEqual([
				{
					action: "write",
					path: editor.path,
					size: 2,
					contentType: editor.contentType,
				},
			]);
			expect(fixture.objects.get(game.path)?.bytes).toEqual(Uint8Array.of(4, 5, 6));
			expect(fixture.objects.get(editor.path)?.bytes).toEqual(editor.bytes);
			yield* fixture.files.writeFx(editor.path, editor.bytes, editor.contentType);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(3);
			yield* fixture.files.writeFx(game.path, game.bytes, "application/octet-stream");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(4);
		}),
);

it.effect(
	"shares concurrent Game grant acquisition but retires access with its exact document",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const path = "game/saves/game/current.serasave";
			yield* Effect.all(
				[
					fixture.files.statFx(path),
					fixture.files.statFx(path),
				],
				{
					concurrency: "unbounded",
				},
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(2);
			const successor = yield* createRemoteFileSystemFx(
				fixture.connection,
				fixture.dataFetchFn,
			);
			yield* successor.statFx(path);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			fixture.retireFn();
			expect((yield* Effect.result(fixture.files.statFx(path)))._tag).toBe("Failure");
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(3);
		}),
);

it.effect(
	"renews against server issuance time even when the first signing response arrives late",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const signed = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const originalFn = fixture.signingFetchFn.getMockImplementation();
			if (originalFn === undefined) throw new Error("Missing signing fixture.");
			fixture.signingFetchFn.mockImplementationOnce(async (...args) => {
				const response = await originalFn(...args);
				await Effect.runPromise(Deferred.succeed(signed, undefined));
				await Effect.runPromise(Deferred.await(release));
				return response;
			});
			const path = "game/saves/game/current.serasave";
			const pending = yield* fixture.files.statFx(path).pipe(Effect.forkChild);
			yield* Deferred.await(signed);
			yield* TestClock.adjust(120_000);
			yield* Deferred.succeed(release, undefined);
			yield* Fiber.join(pending);
			yield* TestClock.adjust(3_359_000);
			yield* fixture.files.statFx(path);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(2_000);
			yield* fixture.files.statFx(path);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
		}),
);

it.effect(
	"renews a warmed PUT after another batch grant's cooldown before transfer admission",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const warm = {
				path: "game/preferences/sound.music.json",
				bytes: Uint8Array.of(1),
				contentType: "application/json",
			};
			const fresh = {
				...warm,
				path: "game/preferences/sound.sfx.json",
			};
			yield* fixture.files.writeFx(warm.path, warm.bytes, warm.contentType);
			const originalUrl = String(fixture.dataFetchFn.mock.calls[0]?.[0]);
			yield* TestClock.adjust(3_479_000);
			fixture.signingFetchFn.mockResolvedValueOnce(
				new Response(null, {
					status: 429,
					headers: {
						"Retry-After": "60",
					},
				}),
			);
			const pending = yield* fixture.files
				.writeFilesFx([
					warm,
					fresh,
				])
				.pipe(Effect.forkChild);
			yield* TestClock.adjust(60_000);
			yield* Fiber.join(pending);
			const transferred = fixture.dataFetchFn.mock.calls
				.slice(1)
				.map(([input]) => String(input));
			expect(transferred).toHaveLength(2);
			expect(transferred).not.toContain(originalUrl);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(4);
		}),
);

it.effect("renews near-expiry read access before admitting a full S3 rate-limit cooldown", () =>
	Effect.gen(function* () {
		const fixture = yield* createGameGrantFixtureFx();
		const path = "game/saves/game/current.serasave";
		yield* fixture.files.statFx(path);
		const originalUrl = String(fixture.dataFetchFn.mock.calls[0]?.[0]);
		yield* TestClock.adjust(3_569_000);
		fixture.dataFetchFn.mockResolvedValueOnce(
			new Response(null, {
				status: 429,
				headers: {
					"Retry-After": "60",
				},
			}),
		);
		const pending = yield* fixture.files.statFx(path).pipe(Effect.forkChild);
		yield* TestClock.adjust(60_000);
		expect(yield* Fiber.join(pending)).toBeNull();
		expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
		const attempts = fixture.dataFetchFn.mock.calls.slice(1).map(([input]) => String(input));
		expect(attempts).toHaveLength(2);
		expect(attempts[0]).toBe(attempts[1]);
		expect(attempts).not.toContain(originalUrl);
	}),
);
