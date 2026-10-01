import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { Route as MainMenuRouteDefinition } from "~/@routes/_launcher/main-menu";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";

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
	it.each([
		false,
		true,
	])("uses the effective default package and guards new game (saved=%s)", async (saved) => {
		let resolveExportFn: ((saved: boolean) => void) | undefined;
		const exportFn = vi.fn(
			() =>
				new Promise<boolean>((resolve) => {
					resolveExportFn = resolve;
				}),
		);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				diagnostics: {
					exportFn,
				},
			},
		});
		vi.spyOn(MainMenuRouteDefinition, "useLoaderData").mockReturnValue(
			saved
				? [
						{
							slot: "current",
							savedAt: 1,
						},
					]
				: [],
		);
		let resolveClose: (() => void) | undefined;
		const requestClose = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					resolveClose = resolve;
				}),
		);
		const catalogState = {
			type: "ready" as const,
			serapacks: [
				{
					packageId: "competing-official",
					contentHash: "b".repeat(64),
					title: "Other Game",
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					provenance: {
						type: "official",
					} as const,
					source: "bundled" as const,
				},
				{
					packageId: "serakki",
					contentHash: "a".repeat(64),
					title: "Serakki",
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					provenance: {
						type: "official",
					} as const,
					source: "bundled" as const,
				},
			],
		};
		const catalogStateRef = Effect.runSync(
			SubscriptionRef.make<SerapackCatalog.State>(catalogState),
		);
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: catalogStateRef,
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const selectedSerapackCatalog0 = catalog;
		const selectedRendererLifecycle0 = Effect.runSync(
			createRendererLifecycleFx(() => ({
				onCloseFailedFn: () => () => undefined,
				forceCloseFn: () => undefined,
				requestCloseFn: requestClose,
				waitUntilVisibleFn: () => Promise.resolve(performance.now()),
			})),
		);
		const registry = AtomRegistry.make({
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.mergeAll(
						Layer.succeed(SerapackCatalog, selectedSerapackCatalog0),
						Layer.succeed(RendererLifecycle, selectedRendererLifecycle0),
						Layer.effect(
							ApplicationDiagnostics,
							createElectronApplicationDiagnosticsFx(
								() => window.serakki?.diagnostics,
							),
						),
					).pipe(Layer.provideMerge(Reactivity.layer)),
				],
			],

			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.set(SerapackCatalogOwnerAtom, selectedSerapackCatalog0);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
			bootstrapFx: Effect.succeed({
				accent: "rose" as const,
				defaultPackageId: "serakki",
				cheatsAvailable: false,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
				windowMode: "bordered" as const,
			}),
		});
		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		const App = () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(MainMenuRoute),
			);
		const rootRoute = createRootRoute({
			component: App,
		});
		const router = createRouter({
			routeTree: rootRoute,
			history: createMemoryHistory({
				initialEntries: [
					"/main-menu",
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
			(link) => link.textContent?.trim() === (saved ? "Continue" : "New Game"),
		);
		expect(play?.getAttribute("href")).toContain("/action/load-game/serakki");
		if (saved) {
			const newGame = Array.from(container.querySelectorAll("button")).find(
				(button) => button.textContent === "New Game",
			)!;
			await act(async () => newGame.click());
			const confirmed = container.querySelector<HTMLAnchorElement>(
				'[data-ui="MainMenuNewGameConfirmation"] a',
			);
			expect(confirmed?.getAttribute("href")).toContain("newGame=true");
			await act(async () =>
				container
					.querySelector<HTMLButtonElement>(
						'[data-ui="MainMenuNewGameConfirmation"] button',
					)!
					.click(),
			);
			expect(container.querySelector('[data-ui="MainMenuNewGameConfirmation"] a')).toBeNull();
		}
		await act(async () => {
			await Effect.runPromise(
				SubscriptionRef.set(catalogStateRef, {
					type: "ready",
					serapacks: [
						{
							...catalogState.serapacks[1]!,
							provenance: {
								type: "community",
							},
						},
					],
				}),
			);
		});
		await vi.waitFor(() =>
			expect(container.textContent).toContain(saved ? "Continue" : "New Game"),
		);
		const games = Array.from(container.querySelectorAll("a")).find(
			(link) => link.textContent === "Your games",
		);
		expect(games?.getAttribute("href")).toBe("/serapacks");
		expect(
			Array.from(container.querySelectorAll("a")).some(
				(link) => link.textContent?.trim() === (saved ? "Continue" : "New Game"),
			),
		).toBe(true);
		expect(container.textContent).toContain("Your games");
		expect(container.textContent).toContain("Settings");
		expect(container.textContent).toContain("About");
		expect(
			container.querySelector<HTMLElement>('[data-ui="ExportDiagnostics"]')?.textContent,
		).toContain("Export diagnostics");
		expect(
			container.querySelector<HTMLElement>('[data-ui="SerakkiAppVersion"]')?.textContent,
		).toBe(`v${SerakkiAppVersion}`);
		const exportDiagnostics = container.querySelector<HTMLButtonElement>(
			'[data-ui="ExportDiagnostics"]',
		);
		if (exportDiagnostics === null) throw new Error("Expected diagnostics export button.");
		await act(async () => exportDiagnostics.click());
		await vi.waitFor(() => {
			expect(exportFn).toHaveBeenCalledOnce();
			expect(exportDiagnostics.disabled).toBe(true);
			expect(exportDiagnostics.querySelector(".animate-spin")).not.toBeNull();
		});
		await act(async () => {
			resolveExportFn?.(false);
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(exportDiagnostics.disabled).toBe(false));

		const exit = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Exit",
		);
		if (!(exit instanceof HTMLButtonElement)) throw new Error("Expected Exit button.");
		await act(async () => {
			exit.click();
			exit.click();
			await Promise.resolve();
		});
		expect(requestClose).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(exit.disabled).toBe(true));
		await act(async () => {
			resolveClose?.();
			await Promise.resolve();
		});
	});
});
