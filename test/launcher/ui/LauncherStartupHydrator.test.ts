// @vitest-environment jsdom

import { RegistryContext, scheduleTask, useAtomValue } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";

import { StrictMode, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { AccentAtom } from "~/application-settings/atom/AccentAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { AccentDataset } from "~/application-settings/ui/AccentDataset";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { LauncherStartupHydrator } from "~/launcher/ui/LauncherStartupHydrator";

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

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "loading",
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("unused"),
	installFx: () => Effect.die("unused"),
	removeFx: () => Effect.die("unused"),
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
	delete document.documentElement.dataset.accent;
});

describe("LauncherStartupHydrator", () => {
	it("mounts one bootstrap under StrictMode and publishes the shared registry values", async () => {
		const selectedGameDirectoryCatalog0 = catalog;
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
		const bootstrap = vi.fn();
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
			bootstrapFx: Effect.sync(() => {
				bootstrap();
				return {
					accent: "blue" as const,
					defaultPackageId: "built-in",
					cheatsAvailable: true,
					sound: {
						master: 100,
						music: 100,
						sfx: 100,
					},
					windowMode: "bordered" as const,
				};
			}),
		});
		const Probe = () => {
			const startup = useAtomValue(LauncherStartupAtom);
			const accent = useAtomValue(AccentAtom);
			const cheatsAvailable = useAtomValue(CheatAvailabilityAtom);
			return createElement("output", null, `${startup._tag}:${accent}:${cheatsAvailable}`);
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(
				createElement(
					StrictMode,
					null,
					createElement(
						RegistryContext.Provider,
						{
							value: registry,
						},
						createElement(AccentDataset),
						createElement(LauncherStartupHydrator),
						createElement(Probe),
					),
				),
			);
		});

		await vi.waitFor(() => {
			expect(AsyncResult.isSuccess(registry.get(LauncherStartupAtom))).toBe(true);
			expect(container.textContent).toBe("Success:blue:true");
			expect(document.documentElement.dataset.accent).toBe("blue");
		});
		expect(bootstrap).toHaveBeenCalledOnce();
	});
});
