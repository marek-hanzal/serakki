// @vitest-environment jsdom

import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { LauncherAccentReadyAtom } from "~/launcher/atom/LauncherAccentReadyAtom";
import { LauncherHeroReadyAtom } from "~/launcher/atom/LauncherHeroReadyAtom";
import { LauncherHeroUrlAtom } from "~/launcher/atom/LauncherHeroUrlAtom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { retryLauncherStartupAtom } from "~/launcher/atom/retryLauncherStartupAtom";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const harness = vi.hoisted(
	(): {
		lastPackageId: string | null;
		loadFailure: Error | undefined;
		loadedPackageIds: string[];
		preloadInterruptions: number;
		preloadPromise: Promise<void> | undefined;
		preloadedUrls: string[];
	} => ({
		lastPackageId: "package:last",
		loadFailure: undefined,
		loadedPackageIds: [],
		preloadInterruptions: 0,
		preloadPromise: undefined,
		preloadedUrls: [],
	}),
);

// Feature lifecycle is registry-local here; process supervision has its owning regression suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});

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
vi.mock("~/installed-game/fx/readLastPackageIdFx", () => ({
	readLastPackageIdFx: () => Effect.succeed(harness.lastPackageId),
}));
vi.mock("~/game-catalog/fx/loadGameDirectoryFx", () => ({
	loadGameDirectoryFx: ({ packageId }: { readonly packageId: string }) =>
		Effect.suspend(() => {
			harness.loadedPackageIds.push(packageId);
			if (harness.loadFailure !== undefined) return Effect.fail(harness.loadFailure);
			return Effect.succeed({
				descriptor: {
					packageId,
				},
				payload: {
					config: testGameDirectoryConfig,
					resources: [
						{
							uid: "hero",
							type: "image",
							url: "serakki://test/hero",
						},
					],
				},
			});
		}),
}));
vi.mock("~/launcher/fx/preloadLauncherHeroFx", () => ({
	preloadLauncherHeroFx: ({ url }: { readonly url: string }) =>
		Effect.sync(() => {
			harness.preloadedUrls.push(url);
		}).pipe(
			Effect.andThen(
				harness.preloadPromise === undefined
					? Effect.void
					: Effect.promise((_signal) => harness.preloadPromise!).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									harness.preloadInterruptions += 1;
								}),
							),
						),
			),
		),
}));

const builtIn = {
	packageId: "serakki",
	contentHash: "a".repeat(64),
	title: "Serakki",
	runtime: "mini" as const,
	version: "1.0",
	serakki: "1.0",
	projectRevision: 1,
	source: "bundled" as const,
};
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [
				builtIn,
			],
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("unused"),
	installFx: () => Effect.die("unused"),
	removeFx: () => Effect.die("unused"),
};
const lifecycle = Effect.runSync(
	createRendererLifecycleFx(() => ({
		onSystemPauseFn: () => () => undefined,
		onCloseFailedFn: () => () => undefined,
		forceCloseFn: () => undefined,
		requestCloseFn: () => Promise.resolve(),
		waitUntilVisibleFn: () => Promise.resolve(performance.now()),
	})),
);

beforeEach(() => {
	harness.lastPackageId = "package:last";
	harness.loadFailure = undefined;
	harness.loadedPackageIds.length = 0;
	harness.preloadInterruptions = 0;
	harness.preloadPromise = undefined;
	harness.preloadedUrls.length = 0;
	vi.restoreAllMocks();
});

describe("LauncherHeroAtom", () => {
	it("publishes visual readiness while the remaining bootstrap is pending", async () => {
		const loadingCatalog: GameDirectoryCatalog = {
			...catalog,
			refreshFx: Effect.never,
		};
		const selectedGameDirectoryCatalog0 = loadingCatalog;
		const selectedRendererLifecycle0 = lifecycle;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
						Layer.succeed(RendererLifecycle, selectedRendererLifecycle0),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(LauncherStartupAtom);

		await vi.waitFor(() => {
			expect(registry.get(LauncherAccentReadyAtom)).toBe(true);
			expect(registry.get(LauncherHeroReadyAtom)).toBe(true);
		});
		expect(registry.get(LauncherStartupAtom).waiting).toBe(true);

		registry.dispose();
	});

	it("reselects the installed Hero URL on retry", async () => {
		const selectedGameDirectoryCatalog1 = catalog;
		const selectedRendererLifecycle1 = lifecycle;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog1),
						Layer.succeed(RendererLifecycle, selectedRendererLifecycle1),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog1);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle1);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(LauncherStartupAtom);

		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(harness.loadedPackageIds).toEqual([
			"package:last",
		]);
		expect(harness.preloadedUrls).toEqual([
			"serakki://test/hero",
		]);
		expect(registry.get(LauncherHeroUrlAtom)).toBe("serakki://test/hero");

		harness.loadFailure = new Error("package removed");
		registry.set(retryLauncherStartupAtom, undefined);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
			expect(registry.get(LauncherHeroUrlAtom)).toBe("/hero.png");
		});
		expect(harness.preloadedUrls).toEqual([
			"serakki://test/hero",
			"/hero.png",
		]);

		registry.dispose();
	});

	it("uses the public fallback when the last package is unavailable", async () => {
		const selectedGameDirectoryCatalog2 = catalog;
		const selectedRendererLifecycle2 = lifecycle;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog2),
						Layer.succeed(RendererLifecycle, selectedRendererLifecycle2),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		harness.loadFailure = new Error("package removed");
		const createObjectUrl = vi.spyOn(URL, "createObjectURL");
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog2);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle2);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(LauncherStartupAtom);

		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(harness.preloadedUrls).toEqual([
			"/hero.png",
		]);
		expect(createObjectUrl).not.toHaveBeenCalled();
		expect(registry.get(LauncherHeroUrlAtom)).toBe("/hero.png");

		registry.dispose();
	});

	it("interrupts an in-flight installed Hero preload when the registry is disposed", async () => {
		const selectedGameDirectoryCatalog3 = catalog;
		const selectedRendererLifecycle3 = lifecycle;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog3),
						Layer.succeed(RendererLifecycle, selectedRendererLifecycle3),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		let resolvePreload!: () => void;
		harness.preloadPromise = new Promise<void>((resolve) => {
			resolvePreload = resolve;
		});
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog3);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle3);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() =>
			expect(harness.preloadedUrls).toEqual([
				"serakki://test/hero",
			]),
		);

		registry.dispose();
		await vi.waitFor(() => {
			expect(harness.preloadInterruptions).toBe(1);
		});
		resolvePreload();
		await Promise.resolve();
	});
});
