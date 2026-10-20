// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { auth, rpc, createRouterFn, disposeRouterFn } from "./MyWelcome.test/fixture";

it.each([
	{
		entry: "/my/welcome",
		destination: "/my/games",
	},
	{
		entry: "/my/welcome?return=%2Fmy%2Fprofile",
		destination: "/my/profile",
	},
	{
		entry: "/my/welcome?return=https%3A%2Felsewhere.example%2Fmy%2Fmini%2Fclaim",
		destination: "/my/games",
	},
])(
	"continues from $entry to $destination after account settlement",
	async ({ entry, destination }) => {
		rpc.completeFn.mockResolvedValueOnce(auth.user);
		const router = createRouterFn();
		router.history.replace(entry);
		const root = createRoot(document);
		try {
			await act(async () => {
				await router.load();
				root.render(<RouterProvider router={router} />);
			});
			const link = document.querySelector('[data-action="continue to app"]');
			if (!(link instanceof HTMLAnchorElement))
				throw new Error("Welcome continuation is missing.");
			expect(new URL(link.href).pathname).toBe(destination);
		} finally {
			await act(() => root.unmount());
			await disposeRouterFn(router);
		}
	},
);

it.each([
	"/my/mini/claim",
	new URL("/my/mini/claim", window.location.origin).href,
])("continues landing intent %s only after exact account settlement", async (destination) => {
	const completion = Promise.withResolvers<unknown>();
	rpc.completeFn.mockReturnValueOnce(completion.promise);
	const router = createRouterFn();
	router.history.replace(`/my/welcome?return=${encodeURIComponent(destination)}`);
	// This regression owns registration settlement; product admission has its own real-route suite.
	router.routesById["/my/mini/claim/"].options.beforeLoad = undefined;
	try {
		const pending = router.load();
		await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
		expect(router.state.location.pathname).toBe("/my/welcome");
		completion.resolve(auth.user);
		await pending;
		expect(router.state.location.pathname).toBe("/my/mini/claim");
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(rpc.completeFn).toHaveBeenCalledOnce();
	} finally {
		completion.resolve(auth.user);
		await disposeRouterFn(router);
	}
});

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
	changed.history.replace("/my/welcome?return=%2Fmy%2Fmini%2Fclaim");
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
	router.history.replace("/my/welcome?return=%2Fmy%2Fmini%2Fclaim");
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
