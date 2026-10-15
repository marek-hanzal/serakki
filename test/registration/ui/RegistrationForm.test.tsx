// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	RegistrationForm as RegistrationFormView,
	type RegistrationFormProps,
} from "../../../web/my/src/registration/ui/RegistrationForm";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";

const router = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
});
function RegistrationForm(props: RegistrationFormProps) {
	return (
		<RouterContextProvider router={router}>
			<RegistrationFormView {...props} />
		</RouterContextProvider>
	);
}

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let container: HTMLDivElement;
let root: Root;
const apiUrl = "https://api.dev.serakki.test/api";
beforeEach(() => {
	window.history.replaceState(null, "", "/register/");
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(() => root.unmount());
	container.remove();
});

it("waits for confirmed account setup and retries a failed role grant without sending another email", async () => {
	const fetchFn = vi
		.fn()
		.mockResolvedValueOnce(
			new Response(null, {
				status: 503,
			}),
		)
		.mockResolvedValueOnce(
			Response.json({
				id: "verified-user",
				email: "player@example.test",
			}),
		);
	vi.stubGlobal("fetch", fetchFn);
	await act(() =>
		root.render(
			<RegistrationForm
				apiUrl={apiUrl}
				termsVersion="2026-10-15"
				search={{
					complete: 1,
				}}
			/>,
		),
	);
	expect(container.querySelector('[data-ui="RegistrationComplete"]')).toBeNull();
	const retry = container.querySelector("button");
	if (!retry) throw new Error("No completion retry.");
	await act(() => retry.click());
	expect(container.querySelector('[data-ui="RegistrationComplete"]')).not.toBeNull();
	expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
		`${apiUrl}/registration/complete`,
		`${apiUrl}/registration/complete`,
	]);
	expect(fetchFn.mock.calls[1]?.[1]).toMatchObject({
		credentials: "include",
		method: "POST",
		body: "{}",
	});
});

it("admits one send at a time and aborts a detached form without publishing its late success into a replacement", async () => {
	let settleFn: ((response: Response) => void) | undefined;
	const fetchFn = vi.fn<typeof fetch>(
		() =>
			new Promise<Response>((resolve) => {
				settleFn = resolve;
			}),
	);
	vi.stubGlobal("fetch", fetchFn);
	await act(() =>
		root.render(
			<RegistrationForm
				apiUrl={apiUrl}
				termsVersion="2026-10-15"
			/>,
		),
	);
	const form = container.querySelector("form");
	const email = container.querySelector<HTMLInputElement>('input[name="email"]');
	const terms = container.querySelector<HTMLInputElement>('input[name="terms"]');
	if (!form || !email || !terms) throw new Error("No registration form.");
	email.value = "player@example.test";
	terms.checked = true;
	await act(() => {
		form.dispatchEvent(
			new Event("submit", {
				bubbles: true,
				cancelable: true,
			}),
		);
		form.dispatchEvent(
			new Event("submit", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(fetchFn).toHaveBeenCalledTimes(1);
	expect(container.querySelector('[data-ui="RegistrationSent"]')).toBeNull();
	const signal = fetchFn.mock.calls[0]?.[1]?.signal;
	await act(() =>
		root.render(
			<RegistrationForm
				key="replacement"
				apiUrl={apiUrl}
				termsVersion="2026-10-15"
			/>,
		),
	);
	expect(signal?.aborted).toBe(true);
	await act(() =>
		settleFn?.(
			Response.json({
				sent: true,
			}),
		),
	);
	expect(container.querySelector('[data-ui="RegistrationSent"]')).toBeNull();
	expect(container.querySelector('[data-ui="RegistrationComplete"]')).toBeNull();
});
