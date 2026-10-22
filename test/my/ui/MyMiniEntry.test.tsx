// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { mountEntryFn } from "./MyMiniEntry.test/fixture";

const rpc = vi.hoisted(() => ({
	requireStudioFn: vi.fn(),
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

vi.mock("~/entitlement/serverfn/requireStudioFn", () => ({
	requireStudioFn: rpc.requireStudioFn,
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
		rpc.requireStudioFn.mockReset().mockResolvedValue(null);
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
			await act(async () => {
				link.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
			});
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(rpc.requireStudioFn).not.toHaveBeenCalled();
			await act(async () => link.click());
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home");
			expect(rpc.requireStudioFn).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					fetch: fixture.auth.fetchFn,
					signal: expect.any(AbortSignal),
				}),
			);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (path !== "/my/serakki/home") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);
