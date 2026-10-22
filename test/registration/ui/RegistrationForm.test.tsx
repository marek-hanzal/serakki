// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	RegistrationForm as RegistrationFormView,
	type RegistrationForm as RegistrationFormContract,
} from "~/registration/ui/RegistrationForm";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";

const rpc = vi.hoisted(() => ({
	navigateFn: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
	requestFn:
		vi.fn<
			(input: {
				readonly data: {
					readonly email: string;
					readonly terms: true;
					readonly adult: true;
				};
				readonly signal?: AbortSignal;
			}) => Promise<Response>
		>(),
	completeFn:
		vi.fn<
			(input: { readonly signal?: AbortSignal }) => Promise<{
				readonly id: string;
				readonly email: string;
			}>
		>(),
}));
vi.mock("~/authentication/serverfn/authLoginFn", () => ({
	authLoginFn: vi.fn(),
}));
vi.mock("~/registration/serverfn/registrationRequestFn", () => ({
	registrationRequestFn: rpc.requestFn,
}));
vi.mock("~/registration/serverfn/registrationCompleteFn", () => ({
	registrationCompleteFn: rpc.completeFn,
}));

vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => rpc.navigateFn,
}));

const router = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
});
function RegistrationForm(props: RegistrationFormContract.Props) {
	return (
		<RouterContextProvider router={router}>
			<RegistrationFormView {...props} />
		</RouterContextProvider>
	);
}

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
	window.history.replaceState(null, "", "/register/");
	rpc.navigateFn.mockClear();
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(() => root.unmount());
	container.remove();
});

it("submits the edited handoff email with explicit Terms and adult declarations and preserves the destination", async () => {
	let leaveFn!: () => void;
	const leaving = new Promise<void>((resolveFn) => {
		leaveFn = resolveFn;
	});
	rpc.navigateFn.mockReturnValueOnce(leaving);
	rpc.requestFn.mockResolvedValue(
		Response.json({
			sent: true,
		}),
	);
	await act(() =>
		root.render(
			<RegistrationForm
				search={{
					return: "/my/serakki/home",
					email: "unknown@example.test",
				}}
			/>,
		),
	);
	const form = container.querySelector("form");
	const email = container.querySelector<HTMLInputElement>('input[name="email"]');
	const terms = container.querySelector<HTMLInputElement>('input[name="terms"]');
	const adult = container.querySelector<HTMLInputElement>('input[name="adult"]');
	if (!form || !email || !terms || !adult) throw new Error("No registration form.");
	expect(email.value).toBe("unknown@example.test");
	expect(terms.checked).toBe(false);
	expect(adult.checked).toBe(false);
	expect(rpc.requestFn).not.toHaveBeenCalled();
	email.value = "player@example.test";
	terms.checked = true;
	adult.checked = true;
	await act(() => {
		form.dispatchEvent(
			new Event("submit", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(rpc.requestFn.mock.calls[0]?.[0]?.data).toEqual({
		email: "player@example.test",
		terms: true,
		adult: true,
		return: "/my/serakki/home",
	});
	expect(rpc.navigateFn).toHaveBeenCalledWith({
		to: "/register/check-email",
		search: {
			email: "player@example.test",
			return: "/my/serakki/home",
		},
	});
	const submit = container.querySelector<HTMLButtonElement>('button[type="submit"]');
	expect(submit?.disabled).toBe(true);
	await act(() => {
		form.dispatchEvent(
			new Event("submit", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(rpc.requestFn).toHaveBeenCalledOnce();
	await act(() => leaveFn());
	expect(submit?.disabled).toBe(false);
	expect(rpc.completeFn).not.toHaveBeenCalled();
	rpc.requestFn.mockResolvedValueOnce(
		new Response(null, {
			status: 423,
		}),
	);
	await act(() => {
		form.dispatchEvent(
			new Event("submit", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(rpc.navigateFn).toHaveBeenLastCalledWith({
		to: "/register/overcrowded",
		search: {
			return: "/my/serakki/home",
		},
	});
});
