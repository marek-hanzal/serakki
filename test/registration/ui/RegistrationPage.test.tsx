// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	Outlet,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { RegistrationPage } from "~/registration/ui/RegistrationPage";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

vi.mock("~/authentication/serverfn/AuthServerFns", () => ({
	authLoginFn: vi.fn(),
}));
vi.mock("~/registration/serverfn/RegistrationServerFns", () => ({
	registrationRequestFn: vi.fn(),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	{
		handoff: false,
		draft: true,
	},
	{
		handoff: true,
		draft: false,
	},
	{
		handoff: true,
		draft: true,
	},
])(
	"admits the login email prefill without replacing drafts through hydration and return changes: %j",
	async ({ handoff, draft }) => {
		const parent = createRootRoute({
			component: Outlet,
		});
		const registration = createRoute({
			getParentRoute: () => parent,
			path: "register",
			validateSearch: RegistrationSearchSchema,
			component: Outlet,
		});
		const index = createRoute({
			getParentRoute: () => registration,
			path: "/",
			component: RegistrationPage,
		});
		const unknown = createRoute({
			getParentRoute: () => registration,
			path: "unknown",
			component: RegistrationPage,
		});
		const routeTree = parent.addChildren([
			registration.addChildren([
				index,
				unknown,
			]),
		]);
		const server = createRouter({
			routeTree,
			history: createMemoryHistory({
				initialEntries: [
					handoff ? "/register/unknown" : "/register",
				],
			}),
		});
		await server.load();
		const element = document.createElement("div");
		element.innerHTML = renderToString(<RouterProvider router={server} />);
		document.body.append(element);
		const email = element.querySelector<HTMLInputElement>('input[name="email"]');
		const terms = element.querySelector<HTMLInputElement>('input[name="terms"]');
		const form = element.querySelector("form");
		const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]');
		if (!email || !terms || !form || !submit)
			throw new Error("Missing registration draft controls.");
		if (draft) {
			email.value = "draft@example.test";
			terms.checked = true;
			const nativeSubmitFn = vi.fn((event: Event) => event.preventDefault());
			form.addEventListener("submit", nativeSubmitFn);
			submit.click();
			form.removeEventListener("submit", nativeSubmitFn);
			expect(nativeSubmitFn).not.toHaveBeenCalled();
		}
		expect([
			...new FormData(form),
		]).toEqual([]);
		expect(form.method).toBe("post");
		expect(email.disabled).toBe(true);
		expect(terms.disabled).toBe(true);
		expect(submit.disabled).toBe(true);
		const client = createRouter({
			routeTree,
			history: createMemoryHistory({
				initialEntries: [
					handoff
						? "/register/unknown?return=%2Fmy%2Fprofile&email=unknown%40example.test"
						: "/register?return=%2Fmy%2Fprofile",
				],
			}),
		});
		await client.load();
		const recoveries: unknown[] = [];
		const root = hydrateRoot(element, <RouterProvider router={client} />, {
			onRecoverableError: (cause) => recoveries.push(cause),
		});
		try {
			await act(async () => {});
			await act(() =>
				client.navigate({
					to: handoff ? "/register/unknown" : "/register",
					search: {
						return: "/my/mini/claim",
						email: handoff ? "unknown@example.test" : undefined,
					},
				}),
			);
			expect(element.querySelector('input[name="email"]')).toBe(email);
			expect(element.querySelector('input[name="terms"]')).toBe(terms);
			expect(email.value).toBe(draft ? "draft@example.test" : "unknown@example.test");
			expect(terms.checked).toBe(draft);
			expect(email.disabled).toBe(false);
			expect(terms.disabled).toBe(false);
			expect(submit.disabled).toBe(false);
			const login = element.querySelector<HTMLAnchorElement>('a[href^="/login"]');
			expect(new URL(login?.href ?? "").searchParams.get("return")).toBe("/my/mini/claim");
			expect(recoveries).toEqual([]);
		} finally {
			await act(() => root.unmount());
			client.history.destroy();
			server.history.destroy();
			element.remove();
		}
	},
);
