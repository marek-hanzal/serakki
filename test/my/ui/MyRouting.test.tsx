// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToReadableStream } from "react-dom/server";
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

it("hydrates neutral registration before consuming completion from browser search", async () => {
	vi.stubGlobal("__SERAKKI_TERMS_VERSION__", "2026-10-15");
	rpc.completeFn.mockResolvedValue({
		id: "verified-player",
		email: "player@example.test",
	});
	const serverRouter = getRouter();
	serverRouter.update({
		context: serverRouter.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/register",
			],
		}),
	});
	await serverRouter.load();
	const stream = await renderToReadableStream(<RouterProvider router={serverRouter} />);
	await stream.allReady;
	const html = await new Response(stream).text();
	document.open();
	document.write(`<!doctype html>${html}`);
	document.close();
	expect(document.querySelector('[data-ui="RegistrationForm"]')).not.toBeNull();
	const router = getRouter();
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/register?complete=1",
			],
		}),
	});
	await router.load();
	const recoverFn = vi.fn();
	const root = hydrateRoot(document, <RouterProvider router={router} />, {
		onRecoverableError: recoverFn,
	});
	try {
		await vi.waitFor(async () => {
			await act(async () => {
				await new Promise((resolveFn) => setTimeout(resolveFn, 0));
			});
			expect(document.querySelector('[data-ui="RegistrationComplete"]')).not.toBeNull();
		});
		expect(recoverFn).not.toHaveBeenCalled();
		expect(rpc.completeFn).toHaveBeenCalledOnce();
	} finally {
		await act(() => root.unmount());
		serverRouter.history.destroy();
		router.history.destroy();
	}
});

it("retains a typed Studio deep return URL through account search and login submission", async () => {
	vi.stubGlobal("__SERAKKI_TERMS_VERSION__", "2026-10-15");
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
			routeId: "/login",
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
