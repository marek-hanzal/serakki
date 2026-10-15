// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Deferred, Effect } from "effect";
import { LoginForm } from "../../../web/my/src/login/ui/LoginForm";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
it("sends one pending login and retires detached requests before their late success", async () => {
	window.history.replaceState(
		null,
		"",
		"/login/?return=https%3A%2F%2Fstudio.serakki.test%2F%3FprojectId%3Dexample",
	);
	const pending = Effect.runSync(Deferred.make<Response>());
	const fetchFn = vi.fn<typeof fetch>(() => Effect.runPromise(Deferred.await(pending)));
	vi.stubGlobal("fetch", fetchFn);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(() => root.render(<LoginForm apiUrl="https://api.serakki.test/api" />));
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
		expect(fetchFn).toHaveBeenCalledTimes(1);
		expect(JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))).toEqual({
			email: "player@example.test",
			return: "https://studio.serakki.test/?projectId=example",
		});
		const signal = fetchFn.mock.calls[0]?.[1]?.signal;
		await act(() =>
			root.render(
				<LoginForm
					key="replacement"
					apiUrl="https://api.serakki.test/api"
				/>,
			),
		);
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
