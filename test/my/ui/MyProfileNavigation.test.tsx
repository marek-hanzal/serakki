// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { mountEntryFn } from "./MyMiniEntry.test/fixture";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<() => Promise<EntitlementSchema.Type[]>>(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.readFn,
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
	{
		features: [
			"mini",
			"desktop-serakki",
		],
		destinations: [
			"/my/mini/home",
			"/my/serakki/claim",
		],
	},
	{
		features: [
			"desktop-mini",
			"serakki",
		],
		destinations: [
			"/my/mini/claim",
			"/my/serakki/home",
		],
	},
] as const)(
	"routes Profile's game rows from runtime grants $features rather than desktop ownership",
	async ({ features, destinations }) => {
		rpc.readFn.mockReset().mockResolvedValue(
			features.map((feature) => ({
				product: feature,
				code: feature,
				feature,
			})),
		);
		const fixture = await mountEntryFn("/my/profile");
		try {
			expect(fixture.container.querySelector('[data-ui="MyAccount"]')?.textContent).toContain(
				fixture.auth.user.email,
			);
			for (const destination of destinations) {
				const link = fixture.container.querySelector(
					`[data-ui="MyProfileGames"] a[href="${destination}"]`,
				);
				if (!(link instanceof HTMLAnchorElement)) throw new Error("Game row is missing.");
				await act(async () => {
					link.dispatchEvent(
						new MouseEvent("mouseover", {
							bubbles: true,
						}),
					);
				});
				expect(rpc.readFn).toHaveBeenCalledOnce();
				await act(async () => link.click());
				await vi.waitFor(() =>
					expect(fixture.router.state.location.pathname).toBe(destination),
				);
				await act(async () => {
					await fixture.router.navigate({
						to: "/my/profile",
					});
				});
			}
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (!destinations.some((path) => path === "/my/serakki/home"))
				expect(fixture.publicFetchFn).not.toHaveBeenCalled();
			expect(fixture.enterGameFn).not.toHaveBeenCalled();
			const signOut = fixture.container.querySelector('[data-action="sign out"]');
			if (!(signOut instanceof HTMLButtonElement)) throw new Error("Sign-out is missing.");
			await act(async () => signOut.click());
			expect(fixture.signOutFn).toHaveBeenCalledOnce();
		} finally {
			await fixture.closeFn();
		}
	},
);
