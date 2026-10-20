// @vitest-environment jsdom
import { Effect } from "effect";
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

function readEntryLinkFn(container: HTMLElement) {
	const link = container.querySelector('[data-ui="MyGamesMini"] a');
	if (!(link instanceof HTMLAnchorElement)) throw new Error("Mini entry link is missing.");
	return link;
}

it.each([
	"/my/hub",
	"/my/profile",
	"/my/serakki/home",
])("does not infer a Studio entry at %s from the Product code or Serakki runtime", async (path) => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "exact-product",
			code: "studio",
			feature: "mini",
		},
		{
			product: "exact-product",
			code: "studio",
			feature: "serakki",
		},
	]);
	rpc.requireStudioFn.mockReset();
	const fixture = await mountEntryFn(path);
	try {
		if (path === "/my/serakki/home")
			await vi.waitFor(() =>
				expect(fixture.container.querySelector('[data-ui="MySerakkiHome"]')).not.toBeNull(),
			);
		expect(fixture.container.querySelector('a[href="/my/studio/home"]')).toBeNull();
		expect(rpc.readFn).toHaveBeenCalledOnce();
		expect(rpc.requireStudioFn).not.toHaveBeenCalled();
		if (path !== "/my/serakki/home") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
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

it.each([
	{
		feature: "serakki",
		destination: "/my/serakki/home",
	},
	{
		feature: "desktop-serakki",
		destination: "/my/serakki/claim",
	},
])(
	"routes Mini's Serakki invitation from the admitted $feature snapshot without another read",
	async ({ feature, destination }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "mini-product",
				code: "serakki-mini",
				feature: "mini",
			},
			{
				product: "serakki-product",
				code: "serakki",
				feature,
			},
		]);
		const fixture = await mountEntryFn("/my/mini/home");
		try {
			await vi.waitFor(() =>
				expect(fixture.container.querySelector(`a[href="${destination}"]`)).not.toBeNull(),
			);
			const invitation = fixture.container.querySelector(`a[href="${destination}"]`);
			if (!(invitation instanceof HTMLAnchorElement))
				throw new Error("Serakki invitation is missing.");
			await act(async () =>
				invitation.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				),
			);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			await act(async () => invitation.click());
			await vi.waitFor(() =>
				expect(fixture.router.state.location.pathname).toBe(destination),
			);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (fixture.router.state.location.pathname !== "/my/serakki/home")
				expect(fixture.publicFetchFn).not.toHaveBeenCalled();
			expect(fixture.enterGameFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	{
		path: "/my/serakki/claim",
		feature: "serakki",
		destination: "/my/serakki/home",
	},
	{
		path: "/my/serakki/home",
		feature: "serapack-serakki",
		destination: "/my/serakki/claim",
	},
])(
	"admits a direct Serakki $path visit from its exact runtime grant",
	async ({ path, feature, destination }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "serakki-product",
				code: "serakki",
				feature,
			},
		]);
		const fixture = await mountEntryFn(path);
		try {
			expect(fixture.router.state.location.pathname).toBe(destination);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (fixture.router.state.location.pathname !== "/my/serakki/home")
				expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it("borrows the admitted account for Mini sign-out and Profile navigation without product reads", async () => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "mini-product",
			code: "serakki-mini",
			feature: "mini",
		},
	]);
	const fixture = await mountEntryFn("/my/mini/home");
	try {
		await vi.waitFor(() =>
			expect(fixture.container.querySelector('[data-action="sign out"]')).not.toBeNull(),
		);
		const signOut = fixture.container.querySelector('[data-action="sign out"]');
		const profile = fixture.container.querySelector('[data-action="open profile"]');
		if (!(signOut instanceof HTMLButtonElement && profile instanceof HTMLAnchorElement))
			throw new Error("Mini account actions are missing.");
		await act(async () => signOut.click());
		expect(fixture.signOutFn).toHaveBeenCalledOnce();
		await act(async () => {
			profile.dispatchEvent(
				new MouseEvent("mouseover", {
					bubbles: true,
				}),
			);
		});
		expect(fixture.router.state.location.pathname).toBe("/my/mini/home");
		await act(async () => profile.click());
		expect(fixture.router.state.location.pathname).toBe("/my/profile");
		expect(rpc.readFn).toHaveBeenCalledOnce();
		expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		expect(fixture.enterGameFn).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
	}
});

it.each([
	{
		feature: "mini",
		path: "/my/mini/home",
	},
	{
		feature: "desktop-mini",
		path: "/my/mini/claim",
	},
])(
	"opens the whole Mini entry at $path for the admitted account's $feature without a second entitlement request",
	async ({ feature, path }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "exact-product",
				code: "bundle",
				feature,
			},
		]);
		const fixture = await mountEntryFn();
		try {
			const link = readEntryLinkFn(fixture.container);
			expect(new URL(link.href).pathname).toBe(path);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			await act(async () => {
				link.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
			});
			expect(rpc.readFn).toHaveBeenCalledOnce();
			await act(async () => {
				const title = link.querySelector("h2");
				if (!(title instanceof HTMLElement)) throw new Error("Mini title is missing.");
				title.click();
			});
			await vi.waitFor(() => expect(fixture.router.state.location.pathname).toBe(path));
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(rpc.readFn.mock.calls[0]?.[0].fetch).toBe(fixture.auth.fetchFn);
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it("redirects a bookmarked Mini collection without its runtime grant to Claim", async () => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "exact-product",
			code: "bundle",
			feature: "serapack-mini",
		},
	]);
	const fixture = await mountEntryFn("/my/mini/home");
	try {
		expect(fixture.router.state.location.pathname).toBe("/my/mini/claim");
		expect(rpc.readFn).toHaveBeenCalledOnce();
	} finally {
		await fixture.closeFn();
	}
});

it.each([
	{
		path: "/my/mini/home",
		product: "mini-product",
		code: "serakki-mini",
		features: [
			"mini",
			"serapack-mini",
		],
	},
	{
		path: "/my/serakki/home",
		product: "serakki-product",
		code: "serakki",
		features: [
			"serakki",
			"mini",
			"serapack-mini",
		],
	},
])(
	"starts the exact Mini Game from $path without a separate claim or hover preload",
	async ({ path, product, code, features }) => {
		rpc.readFn.mockReset().mockResolvedValue(
			features.map((feature) => ({
				product,
				code,
				feature,
			})),
		);
		const fixture = await mountEntryFn(path);
		try {
			await vi.waitFor(() =>
				expect(
					fixture.container.querySelector(
						'[data-action="play mini"], [data-action="play serapack serakki-mini"]',
					),
				).not.toBeNull(),
			);
			const play = fixture.container.querySelector(
				'[data-action="play mini"], [data-action="play serapack serakki-mini"]',
			);
			if (!(play instanceof HTMLAnchorElement)) throw new Error("Mini Play link is missing.");
			expect(play.getAttribute("href")).toBe("/my/game/serakki-mini/board");
			await act(async () => {
				play.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
				await new Promise((resolveFn) => setTimeout(resolveFn, 100));
			});
			expect(fixture.enterGameFn).not.toHaveBeenCalled();
			await act(async () => {
				play.click();
				await vi.waitFor(() =>
					expect(fixture.enterGameFn).toHaveBeenCalledExactlyOnceWith("serakki-mini"),
				);
			});
			expect(fixture.router.state.location.pathname).toBe("/my/game/serakki-mini/board");
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (path === "/my/mini/home") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	"/my/hub",
	"/my/mini/home",
	"/my/mini/claim",
	"/my/mini/claim/welcome",
	"/my/serakki/claim",
	"/my/serakki/claim/welcome",
	"/my/serakki/home",
])(
	"keeps an unavailable read at %s as an error instead of suggesting a new claim",
	async (path) => {
		rpc.readFn.mockReset().mockResolvedValue(
			new Response(null, {
				status: 503,
			}),
		);
		const fixture = await mountEntryFn(path);
		try {
			expect(fixture.router.state.matches.at(-1)?.status).toBe("error");
			expect(fixture.router.state.location.pathname).toBe(path);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	{
		path: "/my/mini/claim",
		feature: "mini",
		destination: "/my/mini/claim/welcome",
	},
	{
		path: "/my/mini/claim/welcome",
		feature: "desktop-mini",
		destination: "/my/mini/claim",
	},
])(
	"admits $path from the account projection and redirects to $destination",
	async ({ path, feature, destination }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "mini-product",
				code: "serakki-mini",
				feature,
			},
		]);
		const fixture = await mountEntryFn(path);
		try {
			expect(fixture.router.state.location.pathname).toBe(destination);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	"/my/mini/home",
	"/my/serakki/claim",
] as const)(
	"aborts a refreshed %s check on departure and ignores its late redirect",
	async (path) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "exact-product",
				code: "bundle",
				feature: "mini",
			},
		]);
		const fixture = await mountEntryFn();
		let releaseFn = (_grants: EntitlementSchema.Type[]) => {};
		let signal: AbortSignal | undefined;
		try {
			await Effect.runPromise(fixture.catalog.invalidateFx);
			rpc.readFn.mockImplementationOnce((input) => {
				signal = input.signal;
				return new Promise((resolveFn) => {
					releaseFn = resolveFn;
				});
			});
			await act(async () => {
				void fixture.router.navigate({
					to: path,
				});
			});
			await vi.waitFor(() => expect(signal).toBeDefined());
			await act(async () => {
				await fixture.router.navigate({
					to: "/my/profile",
				});
			});
			expect(signal?.aborted).toBe(true);
			await act(async () => {
				releaseFn(
					path === "/my/mini/home"
						? []
						: [
								{
									product: "serakki-product",
									code: "serakki",
									feature: "serakki",
								},
							],
				);
			});
			expect(fixture.router.state.location.pathname).toBe("/my/profile");
			expect(rpc.readFn).toHaveBeenCalledTimes(3);
		} finally {
			await fixture.closeFn();
		}
	},
);
