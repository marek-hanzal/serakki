import { createGameMediaAccessFx } from "~/game-catalog/fx/createGameMediaAccessFx";
import { Effect } from "effect";
import { listGamesFx } from "~/game-catalog/fx/listGamesFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { createStorageGameDirectoryCatalogFx } from "~/game-catalog/fx/createStorageGameDirectoryCatalogFx";
import { readGameDirectoryCandidatesFx } from "~/game-catalog/fx/readGameDirectoryCandidatesFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { packFn } from "~test/pack-catalog/fx/readPackCatalogFx.test/fixture";

it.effect(
	"renews one admitted directory for concurrent media while keeping the accepted manifest and hash inventory fixed",
	() =>
		Effect.gen(function* () {
			const source = "https://premium.test/";
			let pack = GamePackSchema.parse(packFn("game")),
				reads = 0,
				renewals = 0;
			const backend = yield* createStorageGameDirectoryCatalogFx({
				miniGame: {
					source: source,
					projectId: "serakki-mini",
				},
				readEntitlementsFx: Effect.succeed(
					[
						"serakki",
						"serapack-actual",
						"serapack-same",
						"serapack-game",
						"serapack-paid",
						"serapack-free",
						"serapack-Game / % A\0\ud800",
					].map((feature) => ({
						product: "prod_fixture",
						code: "fixture",
						feature,
					})),
				),
				premium: {
					origin: source,
					key: "fixture-key",
				},
				storage: {
					sources: [
						source,
					],
					readProjectFx: () =>
						Effect.sync(() => {
							reads += 1;
							return {
								pack,
								hash: "a".repeat(64),
								packUrl: source + "game/pack.json",
							};
						}),
					readSourceFx: () => Effect.die("No discovery during media access."),
					readFx: () => Effect.die("No Hub projection during media access."),
				},
			});
			const files = yield* backend.readFx("game");
			const loaded = yield* readGameDirectoryCandidatesFx(files, "game");
			if (loaded === undefined) throw new Error("Game missing.");
			const createMediaUrlFx = yield* createGameMediaAccessFx((filename) =>
				Effect.gen(function* () {
					renewals += 1;
					return yield* backend.renewResourceAccessFx(filename);
				}),
			);
			const storage: GameDirectoryStorage = {
				createMediaUrlFx,
				listFx: Effect.succeed(
					files.map((file) => ({
						...file,
						iconUrl: file.resources?.[0]?.url,
					})),
				),
				readFx: () => Effect.die("No package reload."),
				removeFx: () => Effect.die("No mutation."),
			};
			const catalog = yield* listGamesFx().pipe(
				Effect.provideService(GameDirectoryStorage, storage),
			);
			const icon = catalog[0]?.iconUrl;
			if (icon === undefined) throw new Error("Icon missing.");
			const urls = yield* createGameMediaUrlsFx(loaded, storage);
			const media = urls.getFn("hero");
			const identity = readMediaUrlKeyFn(media);
			const first = yield* useMediaUrlFx(media, Effect.succeed);
			yield* TestClock.adjust(3_300_000);
			expect(yield* useMediaUrlFx(media, Effect.succeed)).toBe(first);
			expect(renewals).toBe(0);
			pack = {
				...pack,
				projectRevision: 2,
				resources: pack.resources.map((resource) => ({
					...resource,
					version: "b".repeat(64),
				})),
			};
			yield* TestClock.adjust(600_000);
			const renewed = yield* Effect.all(
				[
					useMediaUrlFx(media, Effect.succeed),
					useMediaUrlFx(icon, Effect.succeed),
				],
				{
					concurrency: "unbounded",
				},
			);
			expect(renewed[0]).not.toBe(first);
			expect(renewed[0]).toBe(renewed[1]);
			expect(renewals).toBe(1);
			expect(reads).toBe(1);
			expect(renewed[0]).toContain("/game/assets/" + "a".repeat(64) + ".avif");
			expect(readMediaUrlKeyFn(urls.getFn("hero"))).toBe(identity);
			expect(loaded.descriptor.projectRevision).toBe(1);
			yield* urls.releaseFx;
			expect((yield* Effect.result(useMediaUrlFx(media, Effect.succeed)))._tag).toBe(
				"Failure",
			);
			for (const filename of [
				"https://evil.test/game/pack.json",
				source + "pack.json",
				source + "game/nested/pack.json",
				source + "game/pack.json?path=other",
				source + "game/../other/pack.json",
			]) {
				expect((yield* Effect.result(backend.renewResourceAccessFx(filename)))._tag).toBe(
					"Failure",
				);
			}
			expect(reads).toBe(1);
		}),
);
