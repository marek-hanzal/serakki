// @vitest-environment jsdom

import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogAtom } from "~/serapack-catalog/atom/CatalogAtom";
import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import { createSerapackCatalogFx } from "~/serapack-catalog/fx/createSerapackCatalogFx";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";

vi.mock("~/application-settings/fx/readAppearanceAccentFx", () => ({
	readAppearanceAccentFx: () => Effect.succeed("rose"),
}));
vi.mock("~/application-settings/fx/readCheatAvailabilityFx", () => ({
	readCheatAvailabilityFx: () => Effect.succeed(false),
}));
vi.mock("~/application-settings/fx/readSoundSettingsFx", () => ({
	readSoundSettingsFx: () =>
		Effect.succeed({
			master: 100,
			music: 100,
			sfx: 100,
		}),
}));
vi.mock("~/window-mode/fx/readWindowModeFx", () => ({
	readWindowModeFx: () => Effect.succeed("bordered"),
}));
vi.mock("~/launcher/atom/LauncherHeroAtom", () => ({
	LauncherHeroAtom: Atom.make(
		Effect.succeed({
			url: "/hero.png",
		}),
	),
}));

const registries: AtomRegistry.AtomRegistry[] = [];
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("Launcher catalog integration", () => {
	it.each([
		{
			name: "an empty catalog remains repairable",
			candidates: [],
			expectedId: null,
		},
		{
			name: "default identity comes from bundled metadata",
			candidates: [
				{
					packageId: "metadata-owned-game",
					filename: "metadata-owned-game.serapack",
					contentHash: "a".repeat(64),
					title: "Selected campaign",
					version: "1.0",
					serakki: "0.5.2",
					projectRevision: 1,
					provenance: {
						type: "community" as const,
					},
					source: "bundled" as const,
					overridesBundled: false,
				},
			],
			expectedId: "metadata-owned-game",
		},
	])("$name", async ({ candidates, expectedId }) => {
		const list = vi.fn(() => candidates);
		const catalog = Effect.runSync(
			createSerapackCatalogFx({
				listFx: Effect.sync(list),
			}),
		);
		const registry = AtomRegistry.make({
			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(SerapackCatalogOwnerAtom, catalog);
		registry.set(
			RendererLifecycleOwnerAtom,
			Effect.runSync(
				createRendererLifecycleFx({
					forceCloseFn: () => undefined,
					requestCloseFn: () => Promise.resolve(),
					waitUntilVisibleFn: () => Promise.resolve(performance.now()),
				}),
			),
		);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(CatalogAtom);
		registry.mount(LauncherStartupAtom);

		await Effect.runPromise(
			AtomRegistry.getResult(registry, LauncherStartupAtom, {
				suspendOnWaiting: true,
			}),
		);

		const startup = registry.get(LauncherStartupAtom);
		if (!AsyncResult.isSuccess(startup)) throw new Error("Expected successful startup.");
		expect(startup.value.defaultPackageId).toBe(expectedId);
		expect(registry.get(SerapackCatalogOwnerAtom)).toBe(catalog);
		expect(registry.get(CatalogAtom)).toEqual({
			type: "ready",
			serapacks: candidates,
		});
		expect(list).toHaveBeenCalledOnce();
	});
});
