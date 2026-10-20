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

it("submits the edited handoff email only after explicit Terms agreement and preserves the destination", async () => {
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
	if (!form || !email || !terms) throw new Error("No registration form.");
	expect(email.value).toBe("unknown@example.test");
	expect(terms.checked).toBe(false);
	expect(rpc.requestFn).not.toHaveBeenCalled();
	email.value = "player@example.test";
	terms.checked = true;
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
});

it("admits one send at a time and aborts a detached form without publishing its late success into a replacement", async () => {
	let settleFn: ((response: Response) => void) | undefined;
	rpc.requestFn.mockImplementation(
		() =>
			new Promise<Response>((resolve) => {
				settleFn = resolve;
			}),
	);
	await act(() => root.render(<RegistrationForm />));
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
	expect(rpc.requestFn).toHaveBeenCalledTimes(1);
	expect(container.querySelector('[data-ui="RegistrationSent"]')).toBeNull();
	const signal = rpc.requestFn.mock.calls[0]?.[0]?.signal;
	await act(() => root.render(<RegistrationForm key="replacement" />));
	expect(signal?.aborted).toBe(true);
	await act(() =>
		settleFn?.(
			Response.json({
				sent: true,
			}),
		),
	);
	expect(rpc.navigateFn).not.toHaveBeenCalled();
});

it("routes a completed account separately from unavailable delivery and keeps the return destination", async () => {
	for (const [status, to] of [
		[
			409,
			"/register/exists",
		],
		[
			503,
			"/register/unavailable",
		],
	] as const) {
		rpc.requestFn.mockResolvedValue(
			new Response(null, {
				status,
			}),
		);
		rpc.navigateFn.mockClear();
		await act(() =>
			root.render(
				<RegistrationForm
					key={status}
					search={{
						return: "/my/serakki/home",
					}}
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
		});
		expect(rpc.navigateFn).toHaveBeenCalledWith({
			to,
			search: {
				return: "/my/serakki/home",
			},
		});
	}
});
