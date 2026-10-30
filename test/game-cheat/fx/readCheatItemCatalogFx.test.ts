import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readCheatItemCatalogFx } from "~/game-cheat/fx/readCheatItemCatalogFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("resolves both catalog preview layers through Material identities and rejects a missing overlay", () => {
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		materials: [
			createTestMaterial("surface:base", "art:base"),
			createTestMaterial("surface:overlay", "art:overlay"),
		],
		items: {
			water: {
				...studioTestConfig.items.water,
				artwork: {
					default: [
						"surface:base",
						"surface:overlay",
					],
					scale: 0.8,
				},
			},
		},
	});
	const catalog = Effect.runSync(
		readCheatItemCatalogFx().pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(config)),
		),
	);
	expect(catalog).toEqual([
		{
			itemUid: "water",
			title: "Water",
			sourceResourceUids: [
				"art:base",
				"art:overlay",
			],
		},
	]);
	const rejected = Effect.runSync(
		readCheatItemCatalogFx().pipe(
			Effect.provideService(
				GameConfigFx,
				prepareGameConfigFn({
					...config,
					materials: [
						createTestMaterial("surface:base", "surface:overlay"),
					],
				}),
			),
			Effect.result,
		),
	);
	expect(Result.isFailure(rejected)).toBe(true);
	if (Result.isFailure(rejected))
		expect(rejected.failure).toMatchObject({
			_tag: "ArtworkMaterialNotFoundError",
			materialUid: "surface:overlay",
		});
});
