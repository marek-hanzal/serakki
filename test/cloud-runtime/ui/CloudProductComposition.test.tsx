// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { RegistryContext } from "@effect/atom-react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { Effect, Scope } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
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
vi.mock("~/entitlement/serverfn/requireStudioFn", () => ({
	requireStudioFn: vi.fn(async () => null),
}));

vi.mock("~/cloud-runtime/layer/CloudRendererLayer", () => ({
	CloudRendererLayer: () => {
		probes.hostFn();
		if (!probes.hostLayer) throw new Error("Missing deterministic cloud host.");
		return probes.hostLayer;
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

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("defers persisted preferences until product entry and shares them across real Editor, Game and dashboard navigation", async () => {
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
	const {
		lifecycle,
		sound,
		soundReadFn,
		cheatReadFn,
		savedFn,
		created,
		project,
		auth,
		hostLayer,
	} = createCloudHostFixtureFn();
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
		expect(element.querySelector('[data-ui="MyProfile"]')?.textContent).toContain(
			auth.user.email,
		);
		expect(soundReadFn).not.toHaveBeenCalled();
		expect(cheatReadFn).not.toHaveBeenCalled();
		expect(RendererAtomRegistry.get(RendererLifecycleOwnerAtom)).toBe(lifecycle);
		await act(async () => {
			await router.navigate({
				to: "/my/studio/$projectId/editor/items/$itemUid/form/$sectionId",
				params: {
					projectId: project.projectId,
					itemUid: "water",
					sectionId: "identity",
				},
				search: {},
			});
		});
		await waitForViewFn("EditorShell");
		await waitForViewFn("EditorItemForm");
		expect(RendererAtomRegistry.get(SoundSettingsAtom)).toEqual(sound);
		expect(RendererAtomRegistry.get(CheatAvailabilityAtom)).toBe(true);
		expect(soundReadFn).toHaveBeenCalledOnce();
		expect(cheatReadFn).toHaveBeenCalledOnce();
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/settings",
				params: {
					packageId: "cloud-game",
				},
				search: {},
			});
		});
		await waitForViewFn("HostedGamePreferences");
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
				to: "/my/game/$packageId/settings",
				params: {
					packageId: "cloud-game",
				},
				search: {},
			});
		});
		await waitForViewFn("HostedGamePreferences");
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
