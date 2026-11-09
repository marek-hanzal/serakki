// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { mountEntryFn } from "./MyMiniEntry.test/fixture";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<
		(input: {
			fetch?: typeof fetch;
			signal?: AbortSignal;
		}) => Promise<EntitlementSchema.Type[] | Response>
	>(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.readFn,
}));
vi.mock("~/purchase-contract/serverfn/readPurchaseContractsFn", () => ({
	readPurchaseContractsFn: async () => [],
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: async () => [],
}));

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/artwork.svg",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps Mini Home cards and account header from replacing a pending departure and restores them after native Back", async () => {
	for (const action of [
		"play mini",
		"get serakki",
	]) {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "mini",
				code: "mini",
				feature: "mini",
			},
			{
				product: "mini",
				code: "mini",
				feature: "serapack-mini",
			},
		]);
		const fixture = await mountEntryFn("/my/mini/home");
		const departure = Promise.withResolvers<void>();
		const destination = action === "play mini" ? "/my/profile" : "/my/hub";
		const route = fixture.router.routesById[destination];
		const destinationLoaderFn = route.options.loader;
		route.options.loader = () => departure.promise;
		try {
			const link = fixture.container.querySelector(`[data-action="${action}"]`);
			if (!(link instanceof HTMLAnchorElement)) throw new Error("Mini Home card is missing.");
			const header = fixture.container.querySelector(
				`[data-action="${destination === "/my/profile" ? "return to hub" : "open profile"}"]`,
			);
			if (!(header instanceof HTMLAnchorElement))
				throw new Error("Account header link is missing.");
			expect(fixture.preferencesReadFn).not.toHaveBeenCalled();
			const readsBeforeDeparture = rpc.readFn.mock.calls.length;
			await act(() => {
				void fixture.router.navigate({
					to: destination,
				});
				link.click();
				header.click();
			});
			expect(fixture.router.state.location.pathname).toBe(destination);
			expect(fixture.router.state.status).toBe("pending");
			expect(rpc.readFn).toHaveBeenCalledTimes(readsBeforeDeparture);
			expect(fixture.preferencesReadFn).not.toHaveBeenCalled();
			await act(() => fixture.router.history.back());
			await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
			expect(fixture.container.querySelector(`[data-action="${action}"]`)).toBe(link);
			expect(fixture.preferencesReadFn).not.toHaveBeenCalled();
			await act(async () => link.click());
			expect(fixture.router.state.location.pathname).toBe(
				action === "play mini" ? "/my/game/serakki-mini/board" : "/my/serakki/claim",
			);
			if (action === "play mini") {
				await vi.waitFor(() =>
					expect(
						fixture.router.state.matches.find(
							(match) => match.routeId === "/my/game/$packageId",
						),
					).toMatchObject({
						status: "success",
						params: { packageId: "serakki-mini" },
					}),
				);
				expect(fixture.preferencesReadFn).toHaveBeenCalledOnce();
			} else {
				expect(fixture.preferencesReadFn).not.toHaveBeenCalled();
			}
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await act(() => departure.resolve());
			route.options.loader = destinationLoaderFn;
			await fixture.closeFn();
		}
	}
});

it.each([
	"/my/hub",
	"/my/profile",
	"/my/serakki/home",
])(
	"opens Studio from %s only for the exact Studio grant, retaining account-bound admission until click",
	async (path) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "exact-product",
				code: "unrelated-bundle",
				feature: "studio",
			},
			{
				product: "game-product",
				code: "serakki",
				feature: "serakki",
			},
		]);
		const fixture = await mountEntryFn(path);
		try {
			await vi.waitFor(() =>
				expect(
					fixture.container.querySelector('[data-action="open studio"]'),
				).not.toBeNull(),
			);
			const link = fixture.container.querySelector('[data-action="open studio"]');
			if (!(link instanceof HTMLAnchorElement)) throw new Error("Studio entry is missing.");
			expect(new URL(link.href).pathname).toBe("/my/studio/home");
			if (path === "/my/serakki/home") {
				const departure = Promise.withResolvers<void>();
				fixture.router.routesById["/my/profile"].options.loader = () => departure.promise;
				try {
					await act(() => {
						void fixture.router.navigate({
							to: "/my/profile",
						});
						link.click();
					});
					expect(fixture.router.state.location.pathname).toBe("/my/profile");
					expect(fixture.router.state.status).toBe("pending");
					expect(fixture.container.querySelector('[data-action="open studio"]')).toBe(
						link,
					);
					await act(() => fixture.router.history.back());
					await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
					expect(fixture.router.state.location.pathname).toBe(path);
					expect(fixture.container.querySelector('[data-action="open studio"]')).toBe(
						link,
					);
				} finally {
					await act(() => departure.resolve());
				}
			}
			const readsBeforeHover = rpc.readFn.mock.calls.length;
			await act(async () => {
				link.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
			});
			expect(rpc.readFn).toHaveBeenCalledTimes(readsBeforeHover);
			await act(async () => link.click());
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home");
			expect(rpc.readFn).toHaveBeenLastCalledWith(
				expect.objectContaining({
					fetch: fixture.auth.fetchFn,
					signal: expect.any(AbortSignal),
				}),
			);
			if (path !== "/my/serakki/home") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);
