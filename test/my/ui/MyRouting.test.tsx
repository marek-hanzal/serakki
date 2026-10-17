// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { getRouter } from "~/router";

const rpc = vi.hoisted(() => ({
	completeFn:
		vi.fn<
			() => Promise<{
				readonly id: string;
				readonly email: string;
			}>
		>(),
	loginFn:
		vi.fn<
			(input: {
				readonly data: {
					readonly email: string;
					readonly return?: string;
				};
			}) => Promise<Response>
		>(),
}));
vi.mock("~/registration/style/registration.css?url", () => ({
	default: "/assets/registration.css",
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
	readWebsiteImageSourceFn: () => "",
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/authentication/serverfn/AuthServerFns", () => ({
	authLoginFn: rpc.loginFn,
}));
vi.mock("~/registration/serverfn/RegistrationServerFns", () => ({
	registrationCompleteFn: rpc.completeFn,
	registrationRequestFn: vi.fn(),
}));
// Account routing owns search and hydration; illustration/source media have their own build proofs.
vi.mock("~/registration/ui/Registration", () => ({
	Registration: ({ form }: { readonly form: React.ReactNode }) => <>{form}</>,
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"/login",
	"/register",
])(
	"rejects a failed %s client navigation before mounting the entry form and preserves only its return",
	async (entry) => {
		const destination = "/my/studio/a/editor/items/list?raw=a+b%20c#notes";
		const query = new URLSearchParams({
			error: "INVALID_TOKEN",
			error_description: "private",
			return: destination,
		});
		const router = getRouter();
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					`${entry}?${query}`,
				],
			}),
		});
		try {
			await router.load();
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(`${entry}/link-expired`),
			);
			expect(router.state.matches.at(-1)?.search).toEqual({
				return: destination,
			});
			expect(rpc.loginFn).not.toHaveBeenCalled();
		} finally {
			router.history.destroy();
		}
	},
);

it("retains a typed Studio deep return URL through account search and login submission", async () => {
	rpc.loginFn.mockResolvedValue(
		Response.json({
			sent: true,
		}),
	);
	const router = getRouter();
	const destination = router.buildLocation({
		to: "/my/studio/$projectId/editor/items/list",
		params: {
			projectId: "~exact.project / ?#",
		},
		search: {},
	}).href;
	const login = router.buildLocation({
		to: "/login",
		search: {
			return: destination,
		},
	});
	router.update({
		context: router.options.context,
		origin: window.location.origin,
		history: createMemoryHistory({
			initialEntries: [
				login.href,
			],
		}),
	});
	const root = createRoot(document);
	try {
		await act(async () => {
			await router.load();
			root.render(<RouterProvider router={router} />);
		});
		expect(router.state.matches.at(-1)).toMatchObject({
			routeId: "/login/",
			search: {
				return: destination,
			},
		});
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(document.querySelector("form")).not.toBeNull();
		});
		const form = document.querySelector("form");
		const email = document.querySelector<HTMLInputElement>('input[name="email"]');
		if (!form || !email) throw new Error("Missing login route form.");
		email.value = "player@example.test";
		await act(async () => {
			form.dispatchEvent(
				new Event("submit", {
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(rpc.loginFn.mock.calls[0]?.[0]?.data).toEqual({
			email: "player@example.test",
			return: destination,
		});
	} finally {
		await act(() => root.unmount());
		router.history.destroy();
	}
});
