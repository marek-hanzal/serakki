// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route as MainMenuRouteDefinition } from "~/@routes/desktop/_launcher/main-menu";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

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
const MainMenuRoute = MainMenuRouteDefinition.options.component;
if (MainMenuRoute === undefined) throw new Error("Main menu route component is missing.");

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe("MainMenu", () => {
	it("wires selected package and destructive newGame intent without native Exit on a browser host", async () => {
		vi.spyOn(MainMenuRouteDefinition, "useLoaderData").mockReturnValue({
			packageId: "selected-metadata-id",
			saves: [
				{
					slot: "current",
					savedAt: 1,
				},
			],
		});
		const catalogState = {
			type: "ready" as const,
			games: [
				{
					packageId: "competing-bundled",
					contentHash: "b".repeat(64),
					title: "Other Game",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					source: "bundled" as const,
				},
				{
					packageId: "selected-metadata-id",
					contentHash: "a".repeat(64),
					title: "Serakki",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					source: "bundled" as const,
				},
			],
		};
		const catalogStateRef = Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>(catalogState),
		);
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: catalogStateRef,
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const selectedGameDirectoryCatalog0 = catalog;
		const selectedRendererLifecycle0 = Effect.runSync(createBrowserRendererLifecycleFx);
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
		registries.push(registry);
		registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
			bootstrapFx: Effect.die("Menu must consume its admitted loader result."),
		});
		const App = () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(TranslationTestProvider, undefined, createElement(MainMenuRoute)),
			);
		const rootRoute = createRootRoute({
			component: Outlet,
		});
		const desktop = createRoute({
			getParentRoute: () => rootRoute,
			path: "desktop",
		});
		const launcher = createRoute({
			getParentRoute: () => desktop,
			id: "_launcher",
		});
		const menu = createRoute({
			getParentRoute: () => launcher,
			path: "main-menu",
			component: App,
		});
		const router = createRouter({
			routeTree: rootRoute.addChildren([
				desktop.addChildren([
					launcher.addChildren([
						menu,
					]),
				]),
			]),
			history: createMemoryHistory({
				initialEntries: [
					"/desktop/main-menu",
				],
			}),
		});
		await router.load();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				createElement(RouterProvider, {
					router,
				}),
			),
		);

		const play = Array.from(container.querySelectorAll("a")).find(
			(link) => link.textContent?.trim() === "Continue",
		);
		expect(play?.getAttribute("href")).toContain(
			"/desktop/action/load-game/selected-metadata-id",
		);
		{
			const newGame = Array.from(container.querySelectorAll("button")).find(
				(button) => button.textContent === "New Game",
			)!;
			await act(async () => newGame.click());
			const confirmed = container.querySelector<HTMLAnchorElement>(
				'[data-ui="MainMenuNewGameConfirmation"] a',
			);
			expect(confirmed?.getAttribute("href")).toContain("newGame=true");
		}
		expect(container.querySelector('[data-action="exit serakki"]')).toBeNull();
		const shortcut = new KeyboardEvent("keydown", {
			key: "e",
			cancelable: true,
		});
		await act(async () => {
			window.dispatchEvent(shortcut);
		});
		expect(shortcut.defaultPrevented).toBe(false);
	});
});
