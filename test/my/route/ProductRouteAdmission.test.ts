// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import {
	createRouterFn,
	entries,
	grants,
	readFn,
	refreshFn,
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

it.each(entries)(
	"keeps failed reads at $path as errors rather than missing-access redirects",
	async ({ path }) => {
		const router = await createRouterFn();
		const cause = Cause.fail(
			new EntitlementError({
				reason: "unavailable",
			}),
		);
		readFn.mockReturnValueOnce(Effect.failCause(cause));
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("error");
		expect(router.state.matches.at(-1)?.error).toBe(cause);
	},
);

it.each(entries)(
	"keeps a defect at $path observable rather than interpreting it as an absent grant",
	async ({ path }) => {
		const cause = Cause.die(new Error("Catalog owner failed."));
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

it.each(entries)(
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
	...entries.map((entry) => ({
		...entry,
		reconcile: false,
	})),
	...entries
		.filter(({ path }) => path.endsWith("/home"))
		.map((entry) => ({
			...entry,
			reconcile: true,
		})),
])(
	"cancels $path's exact waiter (reconcile=$reconcile) and ignores a late result after departure",
	async ({ path, reconcile }) => {
		const response = Promise.withResolvers<readonly EntitlementSchema.Type[]>();
		let signal: AbortSignal | undefined;
		const waiting = Effect.promise((current) => {
			signal = current;
			return response.promise;
		});
		if (reconcile) refreshFn.mockReturnValueOnce(waiting.pipe(Effect.asVoid));
		else readFn.mockReturnValueOnce(waiting);
		const router = await createRouterFn();
		const pending = router.navigate({
			to: path,
			search: reconcile
				? {
						checkout: "complete",
					}
				: {},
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
		expect(readFn).toHaveBeenCalledTimes(reconcile ? 0 : 1);
	},
);

it.each([
	"/my/mini/home",
	"/my/serakki/home",
] as const)(
	"preserves the complete reconciliation Cause at %s before attempting admission",
	async (path) => {
		const rejection = new EntitlementError({
			reason: "unavailable",
		});
		const defect = new Error("Reconciliation teardown failed.");
		refreshFn.mockReturnValueOnce(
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
			to: path,
			search: {
				checkout: "complete",
			},
		});
		expect(executionFn).toHaveBeenCalledOnce();
		const exit = await executionFn.mock.results[0].value;
		if (Exit.isSuccess(exit)) throw new Error("Reconciliation unexpectedly succeeded.");
		expect(router.state.location.pathname).toBe(path);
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
		expect(readFn).not.toHaveBeenCalled();
	},
);
