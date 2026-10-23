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
import { useLoginController } from "~/authentication/ui/useLoginController";
import { useAccountOtpController } from "~/authentication/ui/useAccountOtpController";

const rpc = vi.hoisted(() => ({
	loginFn: vi.fn(),
	verifyFn: vi.fn(),
	navigateFn: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
}));
vi.mock("~/authentication/serverfn/authLoginFn", () => ({
	authLoginFn: rpc.loginFn,
}));
vi.mock("~/authentication/serverfn/authVerifyOtpFn", () => ({
	authVerifyOtpFn: rpc.verifyFn,
}));
vi.mock("~/registration/serverfn/registrationRequestFn", () => ({
	registrationRequestFn: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => rpc.navigateFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

type Entry =
	| {
			readonly type: "login";
			readonly search: useLoginController.Props["search"];
	  }
	| ({
			readonly type: "otp";
	  } & useAccountOtpController.Props);
type Output = useLoginController.Output | useAccountOtpController.Output;

const mountFn = async (initial: Entry) => {
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	let current: Output | undefined;
	let override: Output["submitFn"] | undefined;
	const contentFn = (value: Output) => {
		current = value;
		return (
			<form onSubmit={(event) => void (override ?? value.submitFn)(event)}>
				<input
					name="email"
					defaultValue="player@example.test"
				/>
				<input
					name="otp"
					defaultValue="012345"
				/>
				<button disabled={value.pending}>Submit</button>
			</form>
		);
	};
	function Login(props: useLoginController.Props) {
		return contentFn(useLoginController(props));
	}
	function Otp(props: useAccountOtpController.Props) {
		return contentFn(useAccountOtpController(props));
	}
	const renderFn = async (entry: Entry) => {
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					{entry.type === "login" ? <Login search={entry.search} /> : <Otp {...entry} />}
				</RouterContextProvider>,
			),
		);
	};
	await renderFn(initial);
	return {
		element,
		renderFn,
		readFn: () => {
			if (current === undefined) throw new Error("Missing entry controller.");
			return current;
		},
		submitFn: async (callback?: Output["submitFn"]) => {
			override = callback;
			await act(() => {
				element.querySelector("form")?.dispatchEvent(
					new Event("submit", {
						bubbles: true,
						cancelable: true,
					}),
				);
			});
			override = undefined;
		},
		closeFn: async () => {
			await act(() => root.unmount());
			element.remove();
		},
	};
};

it("retires Login callbacks and pending navigation when only the return target changes, without losing the email draft", async () => {
	const pending = Promise.withResolvers<Response>();
	rpc.loginFn.mockReturnValueOnce(pending.promise).mockResolvedValue(
		Response.json({
			sent: true,
		}),
	);
	const view = await mountFn({
		type: "login",
		search: {
			return: "/my/profile",
		},
	});
	try {
		const old = view.readFn().submitFn;
		await view.submitFn();
		expect(rpc.loginFn).toHaveBeenCalledOnce();
		const signal = rpc.loginFn.mock.calls[0]?.[0]?.signal;
		await view.renderFn({
			type: "login",
			search: {
				return: "/my/serakki/home",
			},
		});
		expect(signal.aborted).toBe(true);
		expect(view.readFn().pending).toBe(false);
		expect(view.element.querySelector<HTMLInputElement>('input[name="email"]')?.value).toBe(
			"player@example.test",
		);
		await view.submitFn(old);
		expect(rpc.loginFn).toHaveBeenCalledOnce();
		await act(() =>
			pending.resolve(
				Response.json({
					sent: true,
				}),
			),
		);
		expect(rpc.navigateFn).not.toHaveBeenCalled();
		await view.submitFn();
		expect(rpc.navigateFn).toHaveBeenCalledExactlyOnceWith({
			to: "/login/check-email",
			search: {
				email: "player@example.test",
				return: "/my/serakki/home",
			},
		});
	} finally {
		pending.resolve(
			Response.json({
				sent: true,
			}),
		);
		await view.closeFn();
	}
});

it.each([
	{
		email: "other@example.test",
		intent: "login",
		return: "/my/profile",
	},
	{
		email: "player@example.test",
		intent: "registration",
		return: "/my/profile",
	},
	{
		email: "player@example.test",
		intent: "login",
		return: "/my/serakki/home",
	},
] as const)(
	"retires OTP callbacks and verification on identity replacement: %j",
	async (replacement) => {
		const pending = Promise.withResolvers<Response>();
		const current = Promise.withResolvers<Response>();
		rpc.verifyFn.mockReturnValueOnce(pending.promise).mockReturnValueOnce(current.promise);
		const view = await mountFn({
			type: "otp",
			intent: "login",
			search: {
				email: "player@example.test",
				return: "/my/profile",
			},
		});
		try {
			const old = view.readFn().submitFn;
			await view.submitFn();
			const signal = rpc.verifyFn.mock.calls[0]?.[0]?.signal;
			await view.renderFn({
				type: "otp",
				intent: "login",
				search: {
					email: "player@example.test",
					return: "/my/profile",
				},
			});
			expect(signal.aborted).toBe(false);
			expect(view.readFn().pending).toBe(true);
			await view.renderFn({
				type: "otp",
				intent: replacement.intent,
				search: {
					email: replacement.email,
					return: replacement.return,
				},
			});
			expect(signal.aborted).toBe(true);
			expect(view.readFn().pending).toBe(false);
			await view.submitFn(old);
			expect(rpc.verifyFn).toHaveBeenCalledOnce();
			await view.submitFn();
			expect(rpc.verifyFn).toHaveBeenCalledTimes(2);
			await act(() =>
				pending.resolve(
					Response.json({
						destination: "https://serakki.test/my/profile",
					}),
				),
			);
			expect(rpc.navigateFn).not.toHaveBeenCalled();
			expect(view.readFn().pending).toBe(true);
			expect(rpc.verifyFn.mock.calls[1]?.[0]?.signal.aborted).toBe(false);
			await act(() =>
				current.resolve(
					new Response(null, {
						status: 400,
					}),
				),
			);
			expect(view.readFn()).toMatchObject({
				pending: false,
				invalid: true,
			});
			expect(rpc.verifyFn.mock.calls[1]?.[0]?.data).toMatchObject({
				intent: replacement.intent,
				return: replacement.return,
			});
		} finally {
			current.resolve(
				new Response(null, {
					status: 400,
				}),
			);
			pending.resolve(
				new Response(null, {
					status: 400,
				}),
			);
			await view.closeFn();
		}
	},
);

it("keeps OTP admission through accepted document navigation and rejects a retired callback with invalid input", async () => {
	const navigation = Promise.withResolvers<void>();
	rpc.verifyFn.mockResolvedValue(
		Response.json({
			destination: "https://serakki.test/my/profile",
		}),
	);
	rpc.navigateFn.mockReturnValueOnce(navigation.promise);
	const view = await mountFn({
		type: "otp",
		intent: "login",
		search: {},
	});
	try {
		const old = view.readFn().submitFn;
		await view.submitFn();
		expect(view.readFn().pending).toBe(true);
		await view.submitFn();
		expect(rpc.verifyFn).toHaveBeenCalledOnce();
		await act(() => navigation.resolve());
		expect(view.readFn().pending).toBe(false);
		await view.renderFn({
			type: "otp",
			intent: "registration",
			search: {},
		});
		const email = view.element.querySelector<HTMLInputElement>('input[name="email"]');
		if (!email) throw new Error("Missing email.");
		email.value = "";
		await view.submitFn(old);
		expect(view.readFn()).toMatchObject({
			invalid: false,
		});
	} finally {
		navigation.resolve();
		await view.closeFn();
	}
});
