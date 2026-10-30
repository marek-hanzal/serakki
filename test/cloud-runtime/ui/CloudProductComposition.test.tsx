import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import type { PropsWithChildren, ReactNode } from "react";
import { motionTestRuntime } from "~test/ui/support/motionReactMock";
// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { RegistryContext } from "@effect/atom-react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { Effect, Layer, Scope } from "effect";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";

import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { createCloudHostFixtureFn } from "./CloudProductComposition.test/fixture";

const probes = vi.hoisted<{
	hostLayer?: ReturnType<typeof createCloudHostFixtureFn>["hostLayer"];
	auth?: BrowserAuth;
	hostFn: ReturnType<typeof vi.fn<() => void>>;
	authFn: ReturnType<typeof vi.fn<() => void>>;
}>(() => ({
	hostFn: vi.fn(),
	authFn: vi.fn(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: async () =>
		[
			"studio",
			"serakki",
		].map((feature) => ({
			product: "exact-product",
			code: "fixture",
			feature,
		})),
}));
vi.mock("~/purchase-contract/serverfn/readPurchaseContractsFn", () => ({
	readPurchaseContractsFn: async () => [],
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: async () => [],
}));

vi.mock("~/cloud-runtime/layer/CloudRendererLayer", () => ({
	CloudRendererLayer: () => {
		probes.hostFn();
		if (!probes.hostLayer) throw new Error("Missing deterministic cloud host.");
		return Layer.mergeAll(
			probes.hostLayer,
			Layer.succeed(GraphicsPreferences, {
				readFx: Effect.succeed(defaultGraphicsSettings),
				writeFx: () => Effect.die("Product navigation must not change graphics."),
			}),
			Layer.succeed(CursorSizePreferences, {
				readFx: Effect.succeed(48),
				writeFx: () => Effect.die("Product navigation must not change cursor size."),
			}),
			Layer.succeed(GameLanguagePreferences, {
				readFx: Effect.succeed("en" as const),
				writeFx: () => Effect.die("Product navigation must not change the language."),
			}),
		);
	},
}));
vi.mock("~/authentication/fx/createBrowserAuthFx", () => ({
	createBrowserAuthFx: () => {
		probes.authFn();
		if (!probes.auth) throw new Error("Missing admitted account.");
		return Effect.succeed(probes.auth);
	},
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));
vi.mock("~/main.css?url", () => ({
	default: "/assets/app.css",
}));
vi.mock("~/my/style/my.css?url", () => ({
	default: "/assets/my.css",
}));

// Pixi drawing is outside document/session ownership; keep the actual hosted menu and card.
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));
vi.mock("~/game-audio/ui/GameAudio", () => ({
	GameAudio: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/game-onboarding/ui/EnteredGameBoard", () => ({
	EnteredGameBoard: () => <div data-ui="Board" />,
}));
vi.mock("~/game-shell/ui/PlayableGameShell", () => ({
	PlayableGameShell: ({
		children,
		menu,
	}: PropsWithChildren<{
		readonly menu?: ReactNode;
	}>) => (
		<main data-ui="GameShell">
			<GameMenuProvider>
				{children}
				{menu}
			</GameMenuProvider>
		</main>
	),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains document host and account through product navigation while Game sessions settle independently", async () => {
	vi.stubGlobal("innerWidth", 1440);
	motionTestRuntime.reset();
	Reflect.deleteProperty(window, "serakki");
	const scrollTo = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTo");
	Object.defineProperty(Element.prototype, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const scope = Scope.makeUnsafe();
	const { lifecycle, soundReadFn, cheatReadFn, savedFn, created, project, auth, hostLayer } =
		createCloudHostFixtureFn();
	probes.auth = auth;
	probes.hostLayer = hostLayer;
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/profile",
			],
		}),
	});
	// Start owns html/body; nesting that document in a div traps React's autoFocus event replay.
	const element = document;
	const root = createRoot(document);
	const waitForViewFn = async (name: string) =>
		vi.waitFor(async () => {
			await act(async () => undefined);
			expect(
				element.querySelector(`[data-ui="${name}"]`),
				`Missing ${name} at ${router.state.location.pathname}`,
			).not.toBeNull();
		});
	const openCheatsFn = async () => {
		const enter = element.querySelector<HTMLButtonElement>('[data-action="enter world"]');
		if (enter) await act(async () => enter.click());
		await waitForViewFn("GameShell");
		await act(async () =>
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		const trigger = element.querySelector<HTMLButtonElement>('[data-action="open cheats"]');
		if (!trigger) throw new Error("Missing hosted Cheats trigger.");
		const board = element.querySelector('[data-ui="Board"]');
		const href = router.state.location.href;
		await act(async () => trigger.click());
		await waitForViewFn("Cheats");
		expect(router.state.location.href).toBe(href);
		expect(element.querySelector('[data-ui="Board"]')).toBe(board);
	};
	try {
		await act(async () => {
			await router.load();
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<RouterProvider router={router} />
				</RegistryContext.Provider>,
			);
		});
		await waitForViewFn("MyProfile");
		expect(soundReadFn).not.toHaveBeenCalled();
		expect(cheatReadFn).not.toHaveBeenCalled();
		expect(RendererAtomRegistry.get(RendererLifecycleOwnerAtom)).toBe(lifecycle);
		await act(async () => {
			await router.navigate({
				to: "/my/studio/$projectId/items/$itemUid/form/$sectionId",
				params: {
					projectId: project.projectId,
					itemUid: "water",
					sectionId: "identity",
				},
				search: {},
			});
		});
		await waitForViewFn("StudioShell");
		await waitForViewFn("StudioItemForm");
		expect(soundReadFn).toHaveBeenCalledOnce();
		expect(cheatReadFn).toHaveBeenCalledOnce();
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/board",
				params: {
					packageId: "cloud-game",
				},
				search: {},
			});
		});
		await openCheatsFn();
		expect(created).toHaveLength(1);
		await act(async () => {
			await router.navigate({
				to: "/my/profile",
			});
		});
		await waitForViewFn("MyProfile");
		expect(router.state.location.pathname).toBe("/my/profile");
		await vi.waitFor(() => expect(savedFn).toHaveBeenCalledOnce());
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/board",
				params: {
					packageId: "cloud-game",
				},
				search: {},
			});
		});
		await openCheatsFn();
		expect(created).toHaveLength(2);
		expect(created[0]).not.toBe(created[1]);
		expect(probes.hostFn).toHaveBeenCalledOnce();
		expect(probes.authFn).toHaveBeenCalledOnce();
		expect(soundReadFn).toHaveBeenCalledOnce();
		expect(cheatReadFn).toHaveBeenCalledOnce();
		expect(Reflect.get(window, "serakki")).toBeUndefined();
	} finally {
		if (scrollTo === undefined) Reflect.deleteProperty(Element.prototype, "scrollTo");
		else Object.defineProperty(Element.prototype, "scrollTo", scrollTo);
		await act(async () => root.unmount());
		await Effect.runPromise(router.options.context.documentRetirementFx);
		router.history.destroy();
	}
});
