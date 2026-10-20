// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { AccountOtpForm } from "~/authentication/ui/AccountOtpForm";
import type { useAccountOtpController } from "~/authentication/ui/useAccountOtpController";

const rpc = vi.hoisted(() => ({
	verifyFn: vi.fn(),
}));
vi.mock("~/authentication/serverfn/authVerifyOtpFn", () => ({
	authVerifyOtpFn: rpc.verifyFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("preserves native credential drafts across return changes and replaces them for a different route email or intent", async () => {
	rpc.verifyFn.mockImplementation(
		async () =>
			new Response(null, {
				status: 400,
			}),
	);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const renderFn = async (props: useAccountOtpController.Props) => {
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					<AccountOtpForm {...props} />
				</RouterContextProvider>,
			),
		);
	};
	const emailFn = () => {
		const email = element.querySelector<HTMLInputElement>('input[name="email"]');
		if (!email) throw new Error("Missing email.");
		return email;
	};
	const digitsFn = () => [
		...element.querySelectorAll<HTMLInputElement>('input[name="otp"]'),
	];
	const pasteFn = async (index: number, text: string) => {
		const event = new Event("paste", {
			bubbles: true,
			cancelable: true,
		});
		Object.defineProperty(event, "clipboardData", {
			value: {
				getData: () => text,
			},
		});
		await act(() => digitsFn()[index]?.dispatchEvent(event));
	};
	const submitFn = async () => {
		await act(() => {
			element.querySelector("form")?.dispatchEvent(
				new Event("submit", {
					bubbles: true,
					cancelable: true,
				}),
			);
		});
	};
	try {
		await renderFn({
			intent: "login",
			search: {
				email: "original@example.test",
				return: "/my/profile",
			},
		});
		const original = emailFn();
		original.value = "draft@example.test";
		await pasteFn(3, "012345");
		const originalDigits = digitsFn();
		await renderFn({
			intent: "login",
			search: {
				email: "original@example.test",
				return: "/my/serakki/home",
			},
		});
		expect(emailFn()).toBe(original);
		expect(emailFn().value).toBe("draft@example.test");
		expect(
			digitsFn()
				.map((input) => input.value)
				.join(""),
		).toBe("012345");
		expect(digitsFn()).toEqual(originalDigits);
		await pasteFn(2, "102 345");
		expect(document.activeElement).toBe(originalDigits[5]);
		await submitFn();
		expect(rpc.verifyFn.mock.calls[0]?.[0]?.data).toEqual({
			intent: "login",
			email: "draft@example.test",
			otp: "102345",
			return: "/my/serakki/home",
		});
		expect(element.textContent).toContain("invalid or expired");
		await renderFn({
			intent: "login",
			search: {
				email: "replacement@example.test",
				return: "/my/serakki/home",
			},
		});
		expect(emailFn()).not.toBe(original);
		expect(emailFn().value).toBe("replacement@example.test");
		expect(
			digitsFn()
				.map((input) => input.value)
				.join(""),
		).toBe("");
		expect(element.textContent).not.toContain("invalid or expired");
		await pasteFn(4, "222222");
		expect(document.activeElement).toBe(digitsFn()[5]);
		expect(originalDigits.every((input) => !input.isConnected)).toBe(true);
		expect(originalDigits.map((input) => input.value).join("")).toBe("102345");
		await submitFn();
		expect(rpc.verifyFn.mock.calls[1]?.[0]?.data).toEqual({
			intent: "login",
			email: "replacement@example.test",
			otp: "222222",
			return: "/my/serakki/home",
		});
		const previous = emailFn();
		await renderFn({
			intent: "registration",
			search: {
				email: "replacement@example.test",
				return: "/my/serakki/home",
			},
		});
		expect(emailFn()).not.toBe(previous);
		expect(
			digitsFn()
				.map((input) => input.value)
				.join(""),
		).toBe("");
		expect(element.textContent).not.toContain("invalid or expired");
		await pasteFn(1, "654321");
		expect(document.activeElement).toBe(digitsFn()[5]);
		expect(
			digitsFn()
				.map((input) => input.value)
				.join(""),
		).toBe("654321");
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
