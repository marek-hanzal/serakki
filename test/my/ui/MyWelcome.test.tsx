// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { Effect, Exit, Layer, Scope } from "effect";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getRouter } from "~/router";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";

const rpc = vi.hoisted(() => ({
	completeFn:
		vi.fn<
			(input: {
				readonly signal?: AbortSignal;
				readonly fetch?: typeof fetch;
			}) => Promise<unknown>
		>(),
}));
vi.mock("~/registration/serverfn/RegistrationServerFns", () => ({
	registrationCompleteFn: rpc.completeFn,
	registrationRequestFn: vi.fn(),
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
	readWebsiteImageSourceFn: () => "",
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

const auth: BrowserAuth = {
	user: {
		id: "verified-player",
		email: "player@example.test",
	},
	fetchFn: vi.fn<typeof fetch>(),
	isRevokedFn: () => false,
	signOutFx: Effect.void,
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(async () => Effect.runPromise(RendererRuntime.installFx(Layer.empty)));
afterAll(async () => RendererRuntime.dispose());
beforeEach(() => rpc.completeFn.mockReset());

const createRouterFn = () => {
	const router = getRouter();
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: auth,
				rendererRuntime: RendererRuntime,
				cloudPreferencesFx: Effect.void,
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				"/my/welcome?return=%2Fmy%2Fserapacks",
			],
		}),
		defaultPendingMs: 0,
		defaultPendingMinMs: 0,
	});
	return router;
};
const disposeRouterFn = async (router: ReturnType<typeof createRouterFn>) => {
	await Effect.runPromise(Scope.close(router.options.context.documentScope, Exit.void));
	router.history.destroy();
};

it("holds Welcome until exact account settlement, stays there and supports another document visit", async () => {
	let settleFn: ((value: unknown) => void) | undefined;
	rpc.completeFn.mockImplementationOnce(
		() =>
			new Promise((resolveFn) => {
				settleFn = resolveFn;
			}),
	);
	const router = createRouterFn();
	const root = createRoot(document);
	const navigationFn = vi.spyOn(router, "navigate");
	try {
		const pending = router.load();
		await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
		await act(() => root.render(<RouterProvider router={router} />));
		expect(document.querySelector('[data-ui="MyWelcome"]')).toBeNull();
		expect(rpc.completeFn.mock.calls[0]?.[0]).toMatchObject({
			fetch: auth.fetchFn,
			signal: expect.any(AbortSignal),
		});
		await act(async () => {
			settleFn?.(auth.user);
			await pending;
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="MyWelcome"]')).not.toBeNull(),
		);
		expect(router.state.location.pathname).toBe("/my/welcome");
		expect(navigationFn).not.toHaveBeenCalled();
		const next = createRouterFn();
		try {
			rpc.completeFn.mockResolvedValueOnce(auth.user);
			await next.load();
			expect(next.state.matches.at(-1)?.status).toBe("success");
			expect(next.state.location.pathname).toBe("/my/welcome");
			expect(rpc.completeFn).toHaveBeenCalledTimes(2);
		} finally {
			await disposeRouterFn(next);
		}
	} finally {
		await act(() => root.unmount());
		await disposeRouterFn(router);
	}
});

it.each([
	401,
	503,
])("leaves My for the public recovery document after completion HTTP %s", async (status) => {
	rpc.completeFn.mockRejectedValueOnce(
		new Response(null, {
			status,
		}),
	);
	const router = createRouterFn();
	const navigationFn = vi.spyOn(router, "navigate").mockResolvedValue();
	try {
		await router.load();
		expect(navigationFn).toHaveBeenCalledWith(
			expect.objectContaining({
				href:
					status === 401
						? `/login?return=${encodeURIComponent("/my/welcome?return=%2Fmy%2Fserapacks")}`
						: "/register/setup-failed?return=%2Fmy%2Fserapacks",
				reloadDocument: true,
				replace: true,
			}),
		);
	} finally {
		await disposeRouterFn(router);
	}
});

it.each([
	"session",
	"unavailable",
] as const)(
	"leaves My after Welcome admission failure %s without attempting completion",
	async (reason) => {
		const router = createRouterFn();
		router.update({
			context: {
				...router.options.context,
				cloudActivationFx: Effect.fail(
					new HostedAuthError({
						reason,
					}),
				),
			},
		});
		const navigationFn = vi.spyOn(router, "navigate").mockResolvedValue();
		try {
			await router.load();
			expect(navigationFn).toHaveBeenCalledWith(
				expect.objectContaining({
					href:
						reason === "session"
							? `/login?return=${encodeURIComponent("/my/welcome?return=%2Fmy%2Fserapacks")}`
							: "/register/setup-failed?return=%2Fmy%2Fserapacks",
					reloadDocument: true,
				}),
			);
			expect(rpc.completeFn).not.toHaveBeenCalled();
		} finally {
			await disposeRouterFn(router);
		}
	},
);

it("reloads a changed account rather than presenting another identity in this document", async () => {
	const changed = createRouterFn();
	const reloadFn = vi.spyOn(changed, "navigate").mockResolvedValue();
	rpc.completeFn.mockResolvedValueOnce({
		...auth.user,
		id: "other-account",
	});
	try {
		await changed.load();
		expect(reloadFn).toHaveBeenCalledWith(
			expect.objectContaining({
				href: expect.stringContaining("/my/welcome"),
				reloadDocument: true,
				replace: true,
			}),
		);
	} finally {
		await disposeRouterFn(changed);
	}
});

it("aborts completion on route departure and suppresses the detached response", async () => {
	let settleFn: ((value: unknown) => void) | undefined;
	rpc.completeFn.mockImplementationOnce(
		() =>
			new Promise((resolveFn) => {
				settleFn = resolveFn;
			}),
	);
	const router = createRouterFn();
	try {
		const pending = router.load();
		await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
		await router.navigate({
			to: "/login",
		});
		await pending;
		expect(rpc.completeFn.mock.calls[0]?.[0]?.signal?.aborted).toBe(true);
		settleFn?.({
			...auth.user,
			id: "late-account",
		});
		await Promise.resolve();
		expect(router.state.location.pathname).toBe("/login");
	} finally {
		await disposeRouterFn(router);
	}
});
