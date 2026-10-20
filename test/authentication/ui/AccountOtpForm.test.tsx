// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { AccountOtpForm } from "~/authentication/ui/AccountOtpForm";

const rpc = vi.hoisted(() => ({
	verifyFn: vi.fn(),
	navigateFn: vi.fn(async () => {}),
}));
vi.mock("~/authentication/serverfn/authVerifyOtpFn", () => ({
	authVerifyOtpFn: rpc.verifyFn,
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => rpc.navigateFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"login",
	"registration",
] as const)("keeps %s credentials out of native GET submissions before hydration", (intent) => {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const element = document.createElement("div");
	element.innerHTML = renderToStaticMarkup(
		<RouterContextProvider router={router}>
			<AccountOtpForm
				intent={intent}
				search={{
					email: "player@example.test",
				}}
			/>
		</RouterContextProvider>,
	);
	const form = element.querySelector("form");
	const button = element.querySelector("button");
	if (!form || !button) throw new Error("Missing native OTP form.");
	for (const input of form.querySelectorAll("input"))
		input.value = input.name === "email" ? "player@example.test" : "0";
	const submitFn = vi.fn((event: Event) => event.preventDefault());
	form.addEventListener("submit", submitFn);
	document.body.append(element);
	try {
		button.click();
		expect(submitFn).not.toHaveBeenCalled();
		expect([
			...new FormData(form),
		]).toEqual([]);
		expect(form.method).toBe("post");
	} finally {
		element.remove();
	}
});

const mountFn = async () => {
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	await act(() =>
		root.render(
			<RouterContextProvider router={router}>
				<AccountOtpForm
					intent="registration"
					search={{
						email: "player@example.test",
						return: "/my/serakki/home",
					}}
				/>
			</RouterContextProvider>,
		),
	);
	const form = element.querySelector("form");
	const email = element.querySelector<HTMLInputElement>('input[name="email"]');
	const code = [
		...element.querySelectorAll<HTMLInputElement>('input[name="otp"]'),
	];
	if (!form || !email || code.length !== 6) throw new Error("Missing OTP controls.");
	email.value = "player@example.test";
	const pasteFn = (index: number, text: string) => {
		const event = new Event("paste", {
			bubbles: true,
			cancelable: true,
		});
		Object.defineProperty(event, "clipboardData", {
			value: {
				getData: () => text,
			},
		});
		code[index]?.dispatchEvent(event);
	};
	await act(() => pasteFn(4, "012345"));
	return {
		element,
		root,
		code,
		pasteFn,
		submitFn: () =>
			form.dispatchEvent(
				new Event("submit", {
					bubbles: true,
					cancelable: true,
				}),
			),
	};
};

it("spreads pasted digits from any box, preserves leading zeros and verifies the exact intent in a fresh document", async () => {
	rpc.verifyFn.mockResolvedValueOnce(
		new Response(null, {
			status: 400,
		}),
	);
	const view = await mountFn();
	try {
		expect(view.code.map((input) => input.value).join("")).toBe("012345");
		expect(document.activeElement).toBe(view.code[5]);
		await act(() => {
			const last = view.code[5];
			if (!last) throw new Error("Missing last digit.");
			last.setSelectionRange(1, 1);
			last.value = "56";
			last.dispatchEvent(
				new InputEvent("input", {
					bubbles: true,
					data: "6",
					inputType: "insertText",
				}),
			);
		});
		expect(view.code[5]?.value).toBe("6");
		await act(() => {
			const second = view.code[1];
			if (!second) throw new Error("Missing second digit.");
			second.value = "";
			second.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Backspace",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(document.activeElement).toBe(view.code[0]);
		expect(view.code[0]?.value).toBe("");
		await act(() => {
			const first = view.code[0];
			if (!first) throw new Error("Missing first digit.");
			first.value = "0";
			first.dispatchEvent(
				new InputEvent("input", {
					bubbles: true,
					data: "0",
				}),
			);
		});
		expect(document.activeElement).toBe(view.code[1]);
		await act(() => view.pasteFn(3, "012 345"));
		await act(() => {
			view.submitFn();
		});
		expect(rpc.verifyFn.mock.calls[0]?.[0]?.data).toEqual({
			intent: "registration",
			email: "player@example.test",
			otp: "012345",
			return: "/my/serakki/home",
		});
		expect(rpc.navigateFn).not.toHaveBeenCalled();
		expect(view.code.map((input) => input.value).join("")).toBe("012345");
		rpc.verifyFn.mockResolvedValueOnce(
			Response.json({
				destination: "https://serakki.test/my/welcome",
			}),
		);
		await act(() => {
			view.submitFn();
		});
		expect(rpc.navigateFn).toHaveBeenCalledExactlyOnceWith({
			href: "https://serakki.test/my/welcome",
			reloadDocument: true,
			replace: true,
		});
	} finally {
		await act(() => view.root.unmount());
		view.element.remove();
	}
});

it("shares no retry and suppresses a detached verification result after the form leaves", async () => {
	const accepted = Promise.withResolvers<Response>();
	rpc.verifyFn.mockReturnValueOnce(accepted.promise);
	const view = await mountFn();
	try {
		await act(() => {
			view.submitFn();
			view.submitFn();
		});
		expect(rpc.verifyFn).toHaveBeenCalledOnce();
		const signal = rpc.verifyFn.mock.calls[0]?.[0]?.signal;
		await act(() => view.root.unmount());
		expect(signal.aborted).toBe(true);
		await act(() =>
			accepted.resolve(
				Response.json({
					destination: "https://serakki.test/my/welcome",
				}),
			),
		);
		expect(rpc.navigateFn).not.toHaveBeenCalled();
	} finally {
		await act(() => view.root.unmount());
		view.element.remove();
	}
});
