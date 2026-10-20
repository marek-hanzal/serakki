// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { LoginPage } from "~/authentication/ui/LoginPage";
import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { expect, it, vi } from "vitest";
import { Deferred, Effect } from "effect";
import { LoginForm as LoginFormView } from "../../../src/authentication/ui/LoginForm";
import {
	createMemoryHistory,
	createRoute,
	RouterProvider,
	Outlet,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import type { useLoginController } from "../../../src/authentication/ui/useLoginController";

const rpc = vi.hoisted(() => ({
	navigateFn: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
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

vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => rpc.navigateFn,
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
		expect(rpc.navigateFn).not.toHaveBeenCalled();
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it.each([
	{
		status: 404,
		to: "/register/unknown",
		email: "player@example.test",
	},
	{
		status: 503,
		to: "/login/unavailable",
	},
])(
	"retains the login claim and return target through its awaited $status navigation",
	async ({ status, to, email: prefill }) => {
		let leaveFn!: () => void;
		const leaving = new Promise<void>((resolveFn) => {
			leaveFn = resolveFn;
		});
		rpc.navigateFn.mockReturnValueOnce(leaving);
		rpc.loginFn.mockResolvedValue(
			new Response(null, {
				status,
			}),
		);
		const element = document.createElement("div");
		const root = createRoot(element);
		try {
			await act(() =>
				root.render(
					<LoginForm
						search={{
							return: "/my/games",
						}}
					/>,
				),
			);
			const form = element.querySelector("form");
			const email = element.querySelector<HTMLInputElement>('input[name="email"]');
			const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]');
			if (!form || !email || !submit) throw new Error("No login controls.");
			email.value = "player@example.test";
			const sendFn = () =>
				form.dispatchEvent(
					new Event("submit", {
						bubbles: true,
						cancelable: true,
					}),
				);
			await act(() => {
				sendFn();
			});
			expect(submit.disabled).toBe(true);
			expect(rpc.navigateFn).toHaveBeenCalledExactlyOnceWith({
				to,
				search:
					status === 404
						? {
								return: "/my/games",
								email: prefill,
							}
						: {
								return: "/my/games",
							},
			});
			await act(() => {
				sendFn();
			});
			expect(rpc.loginFn).toHaveBeenCalledOnce();
			await act(() => leaveFn());
			expect(submit.disabled).toBe(false);
		} finally {
			leaveFn();
			await act(() => root.unmount());
		}
	},
);

it("hydrates neutral static login HTML without losing the catalog return or an email draft", async () => {
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const login = createRoute({
		getParentRoute: () => rootRoute,
		path: "login",
		validateSearch: LoginSearchSchema,
		component: Outlet,
	});
	const index = createRoute({
		getParentRoute: () => login,
		path: "/",
		component: LoginPage,
	});
	const routeTree = rootRoute.addChildren([
		login.addChildren([
			index,
		]),
	]);
	const server = createRouter({
		routeTree,
		history: createMemoryHistory({
			initialEntries: [
				"/login",
			],
		}),
	});
	await server.load();
	const element = document.createElement("div");
	element.innerHTML = renderToString(<RouterProvider router={server} />);
	document.body.append(element);
	const input = element.querySelector<HTMLInputElement>('input[name="email"]');
	const form = element.querySelector("form");
	const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]');
	if (!input || !form || !submit) throw new Error("No prerendered login controls.");
	input.value = "draft@example.test";
	const nativeSubmitFn = vi.fn((event: Event) => event.preventDefault());
	form.addEventListener("submit", nativeSubmitFn);
	submit.click();
	form.removeEventListener("submit", nativeSubmitFn);
	expect(nativeSubmitFn).not.toHaveBeenCalled();
	expect([
		...new FormData(form),
	]).toEqual([]);
	expect(form.method).toBe("post");
	expect(input.disabled).toBe(true);
	expect(submit.disabled).toBe(true);
	const client = createRouter({
		routeTree,
		history: createMemoryHistory({
			initialEntries: [
				"/login?return=%2Fmy%2Fserakki%2Fhome",
			],
		}),
	});
	await client.load();
	let hydrated: ReturnType<typeof hydrateRoot> | undefined;
	try {
		await act(() => {
			hydrated = hydrateRoot(element, <RouterProvider router={client} />);
		});
		expect(element.querySelector('input[name="email"]')).toBe(input);
		expect(input.value).toBe("draft@example.test");
		expect(input.disabled).toBe(false);
		expect(submit.disabled).toBe(false);
		const register = element.querySelector<HTMLAnchorElement>('a[href^="/register"]');
		expect(new URL(register?.href ?? "").searchParams.get("return")).toBe("/my/serakki/home");
	} finally {
		await act(() => hydrated?.unmount());
		element.remove();
	}
});
