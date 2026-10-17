// @vitest-environment jsdom
import { act } from "react";
import { QueryClient } from "@tanstack/react-query";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { useRegistrationFinishController } from "~/registration/ui/useRegistrationFinishController";

const rpc = vi.hoisted(() => ({
	completeFn: vi.fn<(input: { readonly signal?: AbortSignal }) => Promise<unknown>>(),
	navigateFn: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
}));
vi.mock("~/registration/serverfn/RegistrationServerFns", () => ({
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
setupRouterSsrQueryIntegration({
	router,
	queryClient: new QueryClient(),
});
function Completion() {
	useRegistrationFinishController({
		search: {
			return: "/my/dashboard/catalog",
		},
	});
	return null;
}
const view = (
	<RouterContextProvider router={router}>
		<Completion />
	</RouterContextProvider>
);
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => vi.clearAllMocks());

it("continues to the catalog only after account setup succeeds and sends failures to a dedicated retry page", async () => {
	const container = document.createElement("div");
	const root = createRoot(container);
	rpc.completeFn.mockRejectedValueOnce(new Error("Role grant unavailable"));
	try {
		await act(() => root.render(view));
		expect(rpc.navigateFn).toHaveBeenCalledWith({
			to: "/register/setup-failed",
			search: {
				return: "/my/dashboard/catalog",
			},
			replace: true,
		});
		rpc.navigateFn.mockClear();
		rpc.completeFn.mockResolvedValueOnce({
			id: "user",
			email: "player@example.test",
		});
		await act(() => root.render(null));
		await act(() => root.render(view));
		expect(rpc.navigateFn).toHaveBeenCalledWith({
			href: `${window.location.origin}/my/dashboard/catalog`,
			replace: true,
		});
	} finally {
		await act(() => root.unmount());
	}
});

it("aborts detached completion and suppresses its late navigation", async () => {
	let settleFn: ((value: unknown) => void) | undefined;
	rpc.completeFn.mockImplementationOnce(
		() =>
			new Promise((resolveFn) => {
				settleFn = resolveFn;
			}),
	);
	const container = document.createElement("div");
	const root = createRoot(container);
	await act(() => root.render(view));
	const signal = rpc.completeFn.mock.calls[0]?.[0]?.signal;
	await act(() => root.unmount());
	expect(signal?.aborted).toBe(true);
	await act(() =>
		settleFn?.({
			id: "user",
			email: "player@example.test",
		}),
	);
	expect(rpc.navigateFn).not.toHaveBeenCalled();
});
