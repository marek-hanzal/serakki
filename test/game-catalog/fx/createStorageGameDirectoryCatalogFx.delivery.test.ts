import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { createStorageGameDirectoryCatalogFx } from "~/game-catalog/fx/createStorageGameDirectoryCatalogFx";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { packFn } from "~test/pack-catalog/fx/readPackCatalogFx.test/fixture";

it.effect(
	"missing Premium signing configuration cannot publish an unsigned protected URL or block public media",
	() =>
		Effect.gen(function* () {
			const premium = "https://paid.example.test/";
			const publicSource = "https://free.example.test/";
			const entries = new Map<string, StoragePackCatalog.Pack>([
				[
					premium,
					{
						pack: GamePackSchema.parse(packFn("paid")),
						hash: "a".repeat(64),
						packUrl: `${premium}paid/pack.json`,
					},
				],
				[
					publicSource,
					{
						pack: GamePackSchema.parse(packFn("free")),
						hash: "b".repeat(64),
						packUrl: `${publicSource}free/pack.json`,
					},
				],
			]);
			const storage: StoragePackCatalog = {
				sources: [
					premium,
					publicSource,
				],
				readProjectFx: (source, id) => {
					const entry = entries.get(source);
					return Effect.succeed(entry?.pack.projectId === id ? entry : undefined);
				},
				readSourceFx: (url) =>
					Effect.succeed({
						url,
						channel: url === premium ? "premium" : "public",
						packs: [
							...entries,
						]
							.filter(([source]) => source === url)
							.map(([, entry]) => entry),
					}),
				readFx: () => Effect.die("Game must not read the public Hub projection."),
			};
			const games = yield* createStorageGameDirectoryCatalogFx({
				miniGame: {
					source: storage.sources[0] ?? "https://empty.test",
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
				storage,
				premium: {
					origin: premium,
					key: undefined,
				},
			});
			expect((yield* Effect.result(games.readFx("paid")))._tag).toBe("Failure");
			expect((yield* Effect.result(games.listFx))._tag).toBe("Failure");
			const [free] = yield* games.readFx("free");
			expect(free?.resources?.[0]?.url).toBe(
				`${publicSource}free/assets/${"a".repeat(64)}.avif`,
			);
			const configured = yield* createStorageGameDirectoryCatalogFx({
				miniGame: {
					source: storage.sources[0] ?? "https://empty.test",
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
				storage,
				premium: {
					origin: premium,
					key: "fixture-cdn-key",
				},
			});
			expect((yield* configured.readFx("paid"))[0]?.resourceAccess?.baseUrl).toContain(
				"/bcdn_token=HS256-",
			);
			expect((yield* configured.readFx("free"))[0]?.resources?.[0]?.url).toBe(
				free?.resources?.[0]?.url,
			);
		}),
);
