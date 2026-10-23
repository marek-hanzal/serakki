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
import { useRegistrationController } from "~/registration/ui/useRegistrationController";

const rpc = vi.hoisted(() => ({
	requestFn: vi.fn(),
	navigateFn: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
}));
vi.mock("~/authentication/serverfn/authLoginFn", () => ({
	authLoginFn: vi.fn(),
}));
vi.mock("~/registration/serverfn/registrationRequestFn", () => ({
	registrationRequestFn: rpc.requestFn,
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => rpc.navigateFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const mountFn = async () => {
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	let output: useRegistrationController.Output | undefined;
	let override: useRegistrationController.Output["submitFn"] | undefined;
	function Probe(props: useRegistrationController.Props) {
		const current = useRegistrationController(props);
		output = current;
		return (
			<form onSubmit={(event) => void (override ?? current.submitFn)(event)}>
				<input
					name="email"
					defaultValue="player@example.test"
				/>
				<input
					name="terms"
					type="checkbox"
					defaultChecked
				/>
				<input
					name="adult"
					type="checkbox"
					defaultChecked
				/>
				<button disabled={current.pending}>Submit</button>
			</form>
		);
	}
	const renderFn = async (destination: string, replacement = false) => {
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					<Probe
						key={replacement ? "replacement" : "original"}
						search={{
							return: destination,
						}}
					/>
				</RouterContextProvider>,
			),
		);
	};
	await renderFn("/my/profile");
	return {
		element,
		renderFn,
		readFn: () => {
			if (!output) throw new Error("Missing registration controller.");
			return output;
		},
		submitFn: async (callback?: useRegistrationController.Output["submitFn"]) => {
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

it("retires replaced registration requests without letting old completion release the successor's admission", async () => {
	const obsolete = Promise.withResolvers<Response>();
	const current = Promise.withResolvers<Response>();
	const leaving = Promise.withResolvers<void>();
	rpc.requestFn.mockReturnValueOnce(obsolete.promise).mockReturnValueOnce(current.promise);
	rpc.navigateFn.mockReturnValueOnce(leaving.promise);
	const view = await mountFn();
	try {
		await view.submitFn();
		await view.submitFn();
		expect(rpc.requestFn).toHaveBeenCalledOnce();
		const signal = rpc.requestFn.mock.calls[0]?.[0]?.signal;
		await view.renderFn("/my/profile");
		expect(signal.aborted).toBe(false);
		await view.renderFn("/my/serakki/home");
		expect(signal.aborted).toBe(true);
		expect(view.readFn().pending).toBe(false);
		await view.submitFn();
		await act(() =>
			obsolete.resolve(
				Response.json({
					sent: true,
				}),
			),
		);
		expect(rpc.navigateFn).not.toHaveBeenCalled();
		expect(view.readFn().pending).toBe(true);
		expect(rpc.requestFn.mock.calls[1]?.[0]?.signal.aborted).toBe(false);
		await act(() =>
			current.resolve(
				Response.json({
					sent: true,
				}),
			),
		);
		expect(rpc.navigateFn).toHaveBeenCalledExactlyOnceWith({
			to: "/register/check-email",
			search: {
				email: "player@example.test",
				return: "/my/serakki/home",
			},
		});
		await view.submitFn();
		expect(rpc.requestFn).toHaveBeenCalledTimes(2);
		expect(view.readFn().pending).toBe(true);
		await act(() => leaving.resolve());
		expect(view.readFn().pending).toBe(false);
	} finally {
		obsolete.resolve(
			Response.json({
				sent: true,
			}),
		);
		current.resolve(
			Response.json({
				sent: true,
			}),
		);
		leaving.resolve();
		await view.closeFn();
	}
});

it("rejects unstarted callbacks from an old return target or unmounted form before validating Terms or sending a code", async () => {
	rpc.requestFn.mockImplementation(async () =>
		Response.json({
			sent: true,
		}),
	);
	const view = await mountFn();
	try {
		const oldReturn = view.readFn().submitFn;
		await view.renderFn("/my/serakki/home");
		await view.submitFn(oldReturn);
		expect(rpc.requestFn).not.toHaveBeenCalled();
		const terms = view.element.querySelector<HTMLInputElement>('input[name="terms"]');
		if (!terms) throw new Error("Missing Terms control.");
		terms.checked = false;
		await view.submitFn(oldReturn);
		expect(rpc.navigateFn).not.toHaveBeenCalled();
		const detached = view.readFn().submitFn;
		await view.renderFn("/my/serakki/home", true);
		await view.submitFn(detached);
		expect(rpc.requestFn).not.toHaveBeenCalled();
		expect(rpc.navigateFn).not.toHaveBeenCalled();
		await view.submitFn();
		expect(rpc.requestFn.mock.calls[0]?.[0]?.data).toEqual({
			email: "player@example.test",
			terms: true,
			adult: true,
			return: "/my/serakki/home",
		});
	} finally {
		await view.closeFn();
	}
});
