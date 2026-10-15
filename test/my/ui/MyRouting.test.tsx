// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { getRouter } from "../../../web/my/src/router";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";

const admission = vi.hoisted(() => ({
	starts: 0,
	retires: 0,
}));
vi.mock("../../../web/my/src/registration/style/registration.css?url", () => ({
	default: "/assets/registration.css",
}));
vi.mock("../../../web/my/src/launcher/style/my.css?url", () => ({
	default: "/assets/my.css",
}));
vi.mock("~/authentication/fx/createBrowserAuthFx", async () => {
	const { Effect } = await import("effect");
	return {
		createBrowserAuthFx: () =>
			Effect.gen(function* () {
				admission.starts += 1;
				yield* Effect.acquireRelease(Effect.void, () =>
					Effect.sync(() => {
						admission.retires += 1;
					}),
				);
				return {
					user: {
						id: "player",
						email: "player@example.test",
					},
					fetchFn: fetch,
					signOutFx: Effect.void,
				};
			}),
	};
});

it("hydrates the neutral registration document before consuming completion from the browser search", async () => {
	vi.stubGlobal("__SERAKKI_TERMS_VERSION__", "2026-10-15");
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	const fetchFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			id: "verified-player",
			email: "player@example.test",
		}),
	);
	vi.stubGlobal("fetch", fetchFn);
	const serverRouter = getRouter();
	const serverHistory = createMemoryHistory({
		initialEntries: [
			"/register/",
		],
	});
	serverRouter.update({
		history: serverHistory,
	});
	await serverRouter.load();
	const html = renderToString(<RouterProvider router={serverRouter} />);
	document.open();
	document.write(`<!doctype html>${html}`);
	document.close();
	expect(document.querySelector('[data-ui="RegistrationForm"]')).not.toBeNull();
	const router = getRouter();
	const history = createMemoryHistory({
		initialEntries: [
			"/register/?complete=1",
		],
	});
	router.update({
		history,
	});
	await router.load();
	const recoverFn = vi.fn();
	const root = hydrateRoot(document, <RouterProvider router={router} />, {
		onRecoverableError: recoverFn,
	});
	try {
		await vi.waitFor(async () => {
			await act(async () => {
				await new Promise((resolveFn) => setTimeout(resolveFn, 0));
			});
			expect(document.querySelector('[data-ui="RegistrationComplete"]')).not.toBeNull();
		});
		expect(recoverFn).not.toHaveBeenCalled();
		expect(fetchFn).toHaveBeenCalledTimes(1);
		expect(fetchFn.mock.calls[0]?.[0]).toBe(
			"https://api.serakki.test/api/registration/complete",
		);
	} finally {
		await act(() => root.unmount());
		history.destroy();
		serverHistory.destroy();
	}
});
// Artwork belongs to the source build; this proof exercises route admission and form wiring.
vi.mock("../../../web/my/src/registration/ui/Registration", () => ({
	Registration: ({ form }: { readonly form: React.ReactNode }) => <>{form}</>,
}));
vi.mock("../../../web/my/src/launcher/ui/MyCatalog", () => ({
	MyCatalog: () => <p>Catalog</p>,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps normal dashboard route identity across navigation and viewport retirement, and wires login search", async () => {
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.serakki.test/");
	vi.stubGlobal("__SERAKKI_TERMS_VERSION__", "2026-10-15");
	let desktop = true;
	const listeners = new Set<() => void>();
	vi.stubGlobal("matchMedia", () => ({
		matches: desktop,
		addEventListener: (_type: string, notifyFn: () => void) => listeners.add(notifyFn),
		removeEventListener: (_type: string, notifyFn: () => void) => listeners.delete(notifyFn),
	}));
	const fetchFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			sent: true,
		}),
	);
	vi.stubGlobal("fetch", fetchFn);
	const router = getRouter();
	const history = createMemoryHistory({
		initialEntries: [
			"/catalog/",
		],
	});
	router.update({
		history,
	});
	const element = document;
	const root = createRoot(document);
	const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 10));
	try {
		await router.load();
		await act(async () => {
			root.render(<RouterProvider router={router} />);
			await flushFn();
		});
		await vi.waitFor(async () => {
			await act(flushFn);
			expect(element.querySelector('[data-ui="My"]')).not.toBeNull();
		});
		expect(router.state.matches.at(-1)?.routeId).toBe("/_dashboard/catalog");
		const games = element.querySelector<HTMLAnchorElement>('a[href="/games/"]');
		if (!games) throw new Error("Missing typed My Games link.");
		await act(async () => {
			games.click();
			await flushFn();
		});
		expect(router.state.location.pathname).toBe("/games/");
		expect(router.state.matches.at(-1)?.routeId).toBe("/_dashboard/games");
		expect(admission.starts).toBe(1);
		await act(async () => {
			desktop = false;
			for (const notifyFn of listeners) notifyFn();
			await flushFn();
		});
		expect(admission.retires).toBe(1);
		expect(element.querySelector('[data-ui="My"]')).toBeNull();
		await act(async () => {
			desktop = true;
			for (const notifyFn of listeners) notifyFn();
			await flushFn();
		});
		expect(admission.starts).toBe(2);
		expect(router.state.location.pathname).toBe("/games/");
		const destination =
			"https://studio.serakki.test/editor/%22a.b%20%2F%20%3F%23%22/editor/items/list/?sort=name";
		await act(async () => {
			await router.navigate({
				href: HostedAccountRouter.buildLocation({
					to: HostedAccountRouteDefinitions.login.path,
					search: {
						return: destination,
					},
				}).href,
			});
			await flushFn();
		});
		expect(admission.retires).toBe(2);
		expect(router.state.matches.at(-1)).toMatchObject({
			routeId: "/login",
			search: {
				return: destination,
			},
		});
		const form = element.querySelector("form");
		const email = element.querySelector<HTMLInputElement>('input[name="email"]');
		if (!form || !email) throw new Error("Missing login route form.");
		email.value = "player@example.test";
		await act(async () => {
			form.dispatchEvent(
				new Event("submit", {
					bubbles: true,
					cancelable: true,
				}),
			);
			await flushFn();
		});
		expect(JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))).toEqual({
			email: "player@example.test",
			return: destination,
		});
		expect(admission.starts).toBe(2);
	} finally {
		await act(() => root.unmount());
		history.destroy();
	}
});
