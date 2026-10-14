import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it } from "vitest";

import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";

const registries: AtomRegistry.AtomRegistry[] = [];

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("CatalogAtom", () => {
	it("projects authoritative catalog refreshes through the real registry", async () => {
		const catalog = Effect.runSync(
			createGameDirectoryCatalogFx({
				listFx: Effect.succeed([]),
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
		);
		const registry = AtomRegistry.make({
			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(GameDirectoryCatalogOwnerAtom, catalog);
		registry.mount(CatalogAtom);
		await Effect.runPromise(catalog.refreshFx);

		expect(registry.get(CatalogAtom)).toEqual({
			type: "ready",
			games: [],
		});
	});
});
