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

it("retains the email and Terms drafts through neutral hydration and return-only route changes", async () => {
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
	const routeTree = parent.addChildren([
		registration.addChildren([
			index,
		]),
	]);
	const server = createRouter({
		routeTree,
		history: createMemoryHistory({
			initialEntries: [
				"/register",
			],
		}),
	});
	await server.load();
	const element = document.createElement("div");
	element.innerHTML = renderToString(<RouterProvider router={server} />);
	document.body.append(element);
	const email = element.querySelector<HTMLInputElement>('input[name="email"]');
	const terms = element.querySelector<HTMLInputElement>('input[name="terms"]');
	if (!email || !terms) throw new Error("Missing registration draft controls.");
	email.value = "draft@example.test";
	terms.checked = true;
	const client = createRouter({
		routeTree,
		history: createMemoryHistory({
			initialEntries: [
				"/register?return=%2Fmy%2Fprofile",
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
				to: "/register",
				search: {
					return: "/my/serapacks",
				},
			}),
		);
		expect(element.querySelector('input[name="email"]')).toBe(email);
		expect(element.querySelector('input[name="terms"]')).toBe(terms);
		expect(email.value).toBe("draft@example.test");
		expect(terms.checked).toBe(true);
		const login = element.querySelector<HTMLAnchorElement>('a[href^="/login"]');
		expect(new URL(login?.href ?? "").searchParams.get("return")).toBe("/my/serapacks");
		expect(recoveries).toEqual([]);
	} finally {
		await act(() => root.unmount());
		client.history.destroy();
		server.history.destroy();
		element.remove();
	}
});
