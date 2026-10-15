// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Deferred, Effect } from "effect";
import { LoginForm as LoginFormView } from "../../../src/authentication/ui/LoginForm";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import type { useLoginController } from "../../../src/authentication/ui/useLoginController";

const rpc = vi.hoisted(() => ({
	loginFn:
		vi.fn<
			(input: {
				readonly data: {
					readonly email: string;
					readonly return?: string;
				};
				readonly signal?: AbortSignal;
			}) => Promise<Response>
		>(),
}));
vi.mock("~/authentication/serverfn/AuthServerFns", () => ({
	authLoginFn: rpc.loginFn,
}));
vi.mock("~/registration/serverfn/RegistrationServerFns", () => ({
	registrationRequestFn: vi.fn(),
}));

const router = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
});
function LoginForm(props: useLoginController.Props) {
	return (
		<RouterContextProvider router={router}>
			<LoginFormView {...props} />
		</RouterContextProvider>
	);
}

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
it("sends one pending login and retires detached requests before their late success", async () => {
	const pending = Effect.runSync(Deferred.make<Response>());
	rpc.loginFn.mockImplementation(() => Effect.runPromise(Deferred.await(pending)));
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(() =>
			root.render(
				<LoginForm
					search={{
						return: "/my/studio/example/editor/items/list",
					}}
				/>,
			),
		);
		const form = element.querySelector("form");
		const email = element.querySelector<HTMLInputElement>('input[name="email"]');
		if (!form || !email) throw new Error("No login form");
		email.value = "player@example.test";
		await act(() => {
			for (let index = 0; index < 2; index++)
				form.dispatchEvent(
					new Event("submit", {
						bubbles: true,
						cancelable: true,
					}),
				);
		});
		expect(rpc.loginFn).toHaveBeenCalledTimes(1);
		expect(rpc.loginFn.mock.calls[0]?.[0]?.data).toEqual({
			email: "player@example.test",
			return: "/my/studio/example/editor/items/list",
		});
		const signal = rpc.loginFn.mock.calls[0]?.[0]?.signal;
		await act(() => root.render(<LoginForm key="replacement" />));
		expect(signal?.aborted).toBe(true);
		await act(() => {
			Effect.runSync(
				Deferred.succeed(
					pending,
					Response.json({
						sent: true,
					}),
				),
			);
		});
		expect(element.querySelector('[data-ui="LoginSent"]')).toBeNull();
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
