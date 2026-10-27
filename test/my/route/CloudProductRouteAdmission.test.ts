// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import {
	accountFetchFn,
	cloudReadFn,
	createRouterFn,
	gameLoaderFn,
	preferencesFn,
	readFn,
} from "./ProductRouteAdmission.test/fixture";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));

const grantsFn = (...features: string[]) =>
	features.map((feature) => ({
		product: "exact-product",
		code: "unrelated-bundle",
		feature,
	}));

it.each([
	[
		"/my/game/community-world/board",
		"/my/serakki/claim",
	],
	[
		"/my/game/serakki-mini/board",
		"/my/mini/claim",
	],
	[
		"/my/studio/private-project/project/detail",
		"/my/serakki/claim",
	],
] as const)(
	"replaces direct %s with Claim before private work, despite a stale owned display",
	async (path, claim) => {
		readFn.mockReturnValue(Effect.succeed(grantsFn("serakki", "mini", "studio")));
		cloudReadFn.mockReturnValue(Effect.succeed([]));
		const router = await createRouterFn();
		const studioLoaderFn = vi.fn(() => {
			throw new Error("Private project loaded before admission.");
		});
		router.routesById["/my/studio/$projectId"].options.loader = studioLoaderFn;
		router.history.push(path);
		await router.load();
		expect(router.state.location.pathname).toBe(claim);
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(preferencesFn).not.toHaveBeenCalled();
		expect(gameLoaderFn).not.toHaveBeenCalled();
		expect(studioLoaderFn).not.toHaveBeenCalled();
		expect(cloudReadFn).toHaveBeenCalledWith(accountFetchFn);
		expect(readFn).not.toHaveBeenCalled();
		// A reload executes the actual Claim guard rather than bouncing through stale Home ownership.
		await router.load();
		expect(router.state.location.pathname).toBe(claim);
		await router.history.back();
		await router.load();
		expect(router.state.location.pathname).toBe("/my/profile");
	},
);

it.each([
	{
		path: "/my/game/serakki-mini/board",
		features: [
			"mini",
			"serapack-mini",
		],
		preferences: 1,
		gameLoads: 1,
	},
	{
		path: "/my/game/serakki/board",
		features: [
			"serakki",
			"serapack-serakki",
		],
		preferences: 1,
		gameLoads: 1,
	},
	{
		path: "/my/game/community-world/board",
		features: [
			"serakki",
		],
		preferences: 1,
		gameLoads: 1,
	},
	{
		path: "/my/studio/home",
		features: [
			"studio",
		],
		preferences: 0,
		gameLoads: 0,
	},
])(
	"admits $path only from current exact grants, independently of Product codes",
	async ({ path, features, preferences, gameLoads }) => {
		cloudReadFn.mockReturnValue(Effect.succeed(grantsFn(...features)));
		const router = await createRouterFn();
		router.routesById["/my/studio/home"].options.loader = undefined;
		router.history.push(path);
		await router.load();
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(preferencesFn).toHaveBeenCalledTimes(preferences);
		expect(gameLoaderFn).toHaveBeenCalledTimes(gameLoads);
		expect(cloudReadFn).toHaveBeenCalledWith(accountFetchFn);
	},
);

it.each([
	{
		path: "/my/game/serakki/board",
		features: [
			"serakki",
		],
	},
	{
		path: "/my/game/serakki-mini/board",
		features: [
			"mini",
		],
	},
	{
		path: "/my/studio/new",
		features: [
			"serakki",
		],
	},
])(
	"stops an owner missing another Feature at $path without Claim, private loaders or repeat purchase",
	async ({ path, features }) => {
		cloudReadFn.mockReturnValue(Effect.succeed(grantsFn(...features)));
		const router = await createRouterFn();
		const privateLoaderFn = vi.fn();
		router.routesById["/my/studio/new"].options.loader = privateLoaderFn;
		router.history.push(path);
		await router.load();
		const denied = router.state.matches.find((match) => match.status === "error");
		expect(router.state.location.pathname).toBe(path);
		expect(denied?.error).toBeInstanceOf(EntitlementError);
		expect(denied?.error).toMatchObject({
			reason: "forbidden",
		});
		expect(privateLoaderFn).not.toHaveBeenCalled();
		expect(gameLoaderFn).not.toHaveBeenCalled();
		expect(preferencesFn).not.toHaveBeenCalled();
		expect(readFn).not.toHaveBeenCalled();
	},
);

it.each([
	"/my/game/serakki/board",
	"/my/studio/home",
])("preserves unavailable/mixed failure Cause at %s without a purchase redirect", async (path) => {
	const cause = Cause.combine(
		Cause.fail(
			new EntitlementError({
				reason: "unavailable",
			}),
		),
		Cause.combine(Cause.die(new Error("Admission defect.")), Cause.interrupt(42)),
	);
	cloudReadFn.mockReturnValue(Effect.failCause(cause));
	const router = await createRouterFn();
	router.history.push(path);
	await router.load();
	expect(router.state.location.pathname).toBe(path);
	expect(router.state.matches.find((match) => match.status === "error")?.error).toBe(cause);
	expect(preferencesFn).not.toHaveBeenCalled();
	expect(gameLoaderFn).not.toHaveBeenCalled();
});

it("retires a pending cloud admission before a late missing-grant result can redirect its successor", async () => {
	const response = Promise.withResolvers<ReturnType<typeof grantsFn>>();
	let signal: AbortSignal | undefined;
	cloudReadFn.mockReturnValue(
		Effect.promise((current) => {
			signal = current;
			return response.promise;
		}),
	);
	const router = await createRouterFn();
	const pending = router.navigate({
		to: "/my/studio/home",
	});
	await vi.waitFor(() => expect(signal).toBeDefined());
	await router.navigate({
		to: "/my/profile",
	});
	expect(signal?.aborted).toBe(true);
	response.resolve([]);
	await pending;
	expect(router.state.location.pathname).toBe("/my/profile");
	expect(preferencesFn).not.toHaveBeenCalled();
});
