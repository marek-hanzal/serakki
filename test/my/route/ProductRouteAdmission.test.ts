// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import {
	cloudReadFn,
	createRouterFn,
	entries,
	grants,
	noticeReadFn,
	readFn,
} from "./ProductRouteAdmission.test/fixture";

vi.mock("~/purchase-contract/serverfn/readPurchaseContractsFn", () => ({
	readPurchaseContractsFn: async () => [],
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

it.each([
	"/my/serakki/home",
	"/my/studio/home",
] as const)(
	"redirects an admitted %s to the shared original-document Welcome before loading content",
	async (path) => {
		const notice = {
			id: "cs_paid",
			license: "another-paid-license",
			name: "Original purchase",
			at: "2026-10-23T00:00:00.000Z",
			sha256: "a".repeat(64),
		};
		readFn.mockReturnValue(
			Effect.succeed([
				{
					product: "paid",
					code: "bundle",
					feature: path === "/my/studio/home" ? "studio" : "serakki",
				},
			]),
		);
		noticeReadFn.mockResolvedValue([
			notice,
		]);
		const router = await createRouterFn();
		const projectsFn = vi.fn(() => []);
		router.routesById["/my/studio/home"].options.loader = projectsFn;
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe("/my/serakki/claim/welcome");
		expect(router.state.matches.at(-1)?.loaderData).toEqual({
			contracts: [
				notice,
			],
			notices: [
				notice,
			],
		});
		expect(noticeReadFn).toHaveBeenCalledTimes(2);
		expect(projectsFn).not.toHaveBeenCalled();
		// A loader only reads. Only the visible Welcome operation may record display.
		expect(router.state.matches.at(-1)?.status).toBe("success");
		await router.navigate({
			to: "/my/profile",
		});
		noticeReadFn.mockResolvedValue([]);
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
	},
);

it.each(entries)(
	"admits $path from the exact document's $feature grant on repeat visits",
	async ({ path, feature }) => {
		const entitlements = [
			{
				product: "exact-product",
				code: "bundle",
				feature,
			},
		];
		readFn.mockReturnValue(Effect.succeed(entitlements));
		const router = await createRouterFn();
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
		const context = router.state.matches.at(-1)?.context;
		expect(context && "entitlements" in context ? context.entitlements : undefined).toBe(
			entitlements,
		);
		expect(readFn).toHaveBeenCalledOnce();
		await router.navigate({
			to: "/my/profile",
		});
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
	},
);

it.each([
	[
		"/my/mini/claim",
		"/my/mini/claim/welcome",
		"mini",
	],
	[
		"/my/serakki/claim",
		"/my/serakki/home",
		"serakki",
	],
	[
		"/my/serakki/checkout",
		"/my/serakki/home",
		"serakki",
	],
] as const)(
	"keeps %s's current owner out of a stale unowned Claim/Home loop",
	async (path, destination, feature) => {
		readFn.mockReturnValue(Effect.succeed([]));
		cloudReadFn.mockReturnValue(
			Effect.succeed([
				{
					product: "exact-product",
					code: "bundle",
					feature,
				},
			]),
		);
		const router = await createRouterFn();
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(destination);
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(readFn).not.toHaveBeenCalled();
	},
);

it.each(entries)(
	"replaces a denied $path entry with Claim without adding a history entry",
	async ({ path, claim }) => {
		readFn.mockReturnValue(
			Effect.succeed([
				{
					...grants[0],
					feature: "desktop-mini",
				},
			]),
		);
		const router = await createRouterFn();
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(claim);
		await router.history.back();
		await router.load();
		expect(router.state.location.pathname).toBe("/my/profile");
	},
);

it.each(entries.filter(({ path }) => path === "/my/mini/home"))(
	"preserves every failure, defect and interruption from $path's entitlement read",
	async ({ path }) => {
		const cause = Cause.combine(
			Cause.fail(
				new EntitlementError({
					reason: "unavailable",
				}),
			),
			Cause.combine(Cause.die(new Error("Catalog teardown failed.")), Cause.interrupt(42)),
		);
		const router = await createRouterFn();
		readFn.mockReturnValueOnce(Effect.failCause(cause));
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("error");
		expect(router.state.matches.at(-1)?.error).toBe(cause);
	},
);

it.each([
	"/my/mini/claim/welcome",
	"/my/serakki/checkout",
] as const)(
	"cancels %s's exact admission waiter and ignores a late result after departure",
	async (path) => {
		const response = Promise.withResolvers<readonly EntitlementSchema.Type[]>();
		let signal: AbortSignal | undefined;
		const waiting = Effect.promise((current) => {
			signal = current;
			return response.promise;
		});
		readFn.mockReturnValueOnce(waiting);
		const router = await createRouterFn();
		const pending = router.navigate({
			to: path,
		});
		await vi.waitFor(() => expect(signal).toBeDefined());
		await router.navigate({
			to: "/my/profile",
		});
		expect(signal?.aborted).toBe(true);
		response.resolve([]);
		await pending;
		expect(router.state.location.pathname).toBe("/my/profile");
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(readFn).toHaveBeenCalledOnce();
	},
);

it("preserves the complete Checkout admission Cause without redirecting to Claim", async () => {
	const rejection = new EntitlementError({
		reason: "unavailable",
	});
	const defect = new Error("Admission teardown failed.");
	readFn.mockReturnValueOnce(
		Effect.failCause(
			Cause.combine(
				Cause.fail(rejection),
				Cause.combine(Cause.die(defect), Cause.interrupt(42)),
			),
		),
	);
	const router = await createRouterFn();
	const executionFn = vi.spyOn(router.options.context.rendererRuntime, "runPromiseExit");
	await router.navigate({
		to: "/my/serakki/checkout",
	});
	expect(executionFn).toHaveBeenCalledOnce();
	const exit = await executionFn.mock.results[0].value;
	if (Exit.isSuccess(exit)) throw new Error("Admission unexpectedly succeeded.");
	expect(router.state.location.pathname).toBe("/my/serakki/checkout");
	expect(router.state.matches.at(-1)?.error).toBe(exit.cause);
	expect(exit.cause.reasons).toMatchObject([
		{
			_tag: "Fail",
			error: rejection,
		},
		{
			_tag: "Die",
			defect,
		},
		{
			_tag: "Interrupt",
			fiberId: 42,
		},
	]);
	expect(readFn).toHaveBeenCalledOnce();
});
