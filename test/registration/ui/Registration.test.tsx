// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { Registration } from "~/registration/ui/Registration";

vi.mock("virtual:registration-artwork", () => ({
	portal: "/portal.avif",
	companion: "/companion.avif",
	kit: "/kit.avif",
	lantern: "/lantern.avif",
}));
vi.mock("~/registration/ui/RegistrationForm", () => ({
	RegistrationForm: () => <form />,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains the account form and a pre-hydration draft across desktop hydration and viewport changes", async () => {
	let desktop = true;
	const listeners = new Set<() => void>();
	vi.stubGlobal("matchMedia", () => ({
		matches: desktop,
		addEventListener: (_event: string, listenerFn: () => void) => listeners.add(listenerFn),
		removeEventListener: (_event: string, listenerFn: () => void) =>
			listeners.delete(listenerFn),
	}));
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const view = (
		<RouterContextProvider router={router}>
			<Registration
				form={
					<form>
						<input name="email" />
					</form>
				}
			/>
		</RouterContextProvider>
	);
	const container = document.createElement("div");
	container.innerHTML = renderToString(view);
	document.body.append(container);
	const form = container.querySelector("form");
	const email = container.querySelector<HTMLInputElement>('input[name="email"]');
	if (!form || !email) throw new Error("Missing account form.");
	email.value = "player@example.test";
	const recoveries: unknown[] = [];
	const root = hydrateRoot(container, view, {
		onRecoverableError: (cause) => recoveries.push(cause),
	});
	try {
		await act(async () => {});
		expect(container.querySelector("form")).toBe(form);
		for (const nextDesktop of [
			false,
			true,
		]) {
			await act(async () => {
				desktop = nextDesktop;
				for (const notifyFn of listeners) notifyFn();
				window.dispatchEvent(new Event("resize"));
			});
			expect(container.querySelector("form")).toBe(form);
			expect(container.querySelector('input[name="email"]')).toBe(email);
			expect(email.value).toBe("player@example.test");
		}
		expect(recoveries).toEqual([]);
	} finally {
		await act(async () => root.unmount());
		router.history.destroy();
		container.remove();
	}
});
