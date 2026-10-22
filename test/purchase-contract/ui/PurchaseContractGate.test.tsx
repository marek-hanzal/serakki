// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import { PurchaseContractGate } from "~/purchase-contract/ui/PurchaseContractGate";
import { usePurchaseContractGateController } from "~/purchase-contract/ui/usePurchaseContractGateController";

const calls = vi.hoisted(() => ({
	readFn: vi.fn(),
	acknowledgeFn: vi.fn(),
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: calls.readFn,
}));
vi.mock("~/purchase-contract/serverfn/acknowledgePurchaseContractFn", () => ({
	acknowledgePurchaseContractFn: calls.acknowledgeFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const notice = {
	id: "cs_paid",
	license: "serakki",
	name: "Serakki",
	at: "2026-10-23T00:00:00.000Z",
	sha256: "a".repeat(64),
};
const accountFn = (id: string) => ({
	user: {
		id,
		email: `${id}@example.test`,
	},
	fetchFn: vi.fn<typeof fetch>(),
	isRevokedFn: () => false,
	signOutFx: Effect.void,
});

it("keeps content unmounted through failed or unsettled acknowledgment and shares completion with the other entry", async () => {
	calls.readFn.mockReset();
	calls.acknowledgeFn.mockReset();
	let acknowledged = false;
	calls.readFn.mockImplementation(async () =>
		acknowledged
			? []
			: [
					notice,
				],
	);
	calls.acknowledgeFn.mockRejectedValueOnce(new Error("Unavailable"));
	const write = Promise.withResolvers<null>();
	calls.acknowledgeFn.mockImplementation(() =>
		write.promise.then(() => {
			acknowledged = true;
			return null;
		}),
	);
	const auth = accountFn("owner");
	const registry = AtomRegistry.make();
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const mountedFn = vi.fn();
	function Content() {
		useEffect(() => {
			mountedFn();
		}, []);
		return <output>protected</output>;
	}
	const renderFn = async (purpose: "play" | "download") =>
		act(() =>
			root.render(
				<RegistryContext value={registry}>
					<MyAuthContext value={auth}>
						<RouterContextProvider router={router}>
							<PurchaseContractGate
								key={purpose}
								purpose={purpose}
							>
								<Content />
							</PurchaseContractGate>
						</RouterContextProvider>
					</MyAuthContext>
				</RegistryContext>,
			),
		);
	const clickFn = async (action: string) =>
		act(() => {
			const button = container.querySelector(`[data-action="${action}"]`);
			if (!(button instanceof HTMLButtonElement)) throw new Error("Missing control");
			button.click();
		});
	try {
		await renderFn("play");
		expect(mountedFn).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="PurchaseContractGate"]')).not.toBeNull();
		await clickFn("confirm purchase documents");
		expect(mountedFn).not.toHaveBeenCalled();
		await clickFn("retry purchase confirmation");
		expect(mountedFn).not.toHaveBeenCalled();
		expect(calls.acknowledgeFn.mock.lastCall?.[0]?.data).toEqual({
			id: notice.id,
			sha256: notice.sha256,
		});
		await act(() => write.resolve(null));
		expect(mountedFn).toHaveBeenCalledOnce();
		await renderFn("download");
		expect(mountedFn).toHaveBeenCalledTimes(2);
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(2);
		expect(container.querySelector('[data-ui="PurchaseContractGate"]')).toBeNull();
	} finally {
		await act(() => root.unmount());
		registry.dispose();
		container.remove();
	}
});

it("rejects retained controls and late pending reads after the document account is replaced", async () => {
	calls.readFn.mockReset();
	calls.acknowledgeFn.mockReset();
	const old = Promise.withResolvers<unknown>();
	calls.readFn.mockReturnValueOnce(old.promise).mockResolvedValue([
		notice,
	]);
	const registry = AtomRegistry.make();
	const a = accountFn("a"),
		b = accountFn("b");
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let current: usePurchaseContractGateController.Output | undefined;
	function Probe() {
		current = usePurchaseContractGateController({
			purpose: "play",
		});
		return null;
	}
	const renderFn = async (auth: typeof a) =>
		act(() =>
			root.render(
				<RegistryContext value={registry}>
					<MyAuthContext value={auth}>
						<Probe />
					</MyAuthContext>
				</RegistryContext>,
			),
		);
	try {
		await renderFn(a);
		const retiredFn = current?.continueFn;
		await renderFn(b);
		await act(() => old.resolve([]));
		expect(current?.notice?.id).toBe(notice.id);
		await act(() => retiredFn?.());
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		expect(calls.readFn.mock.calls[0]?.[0]?.signal.aborted).toBe(true);
	} finally {
		await act(() => root.unmount());
		registry.dispose();
		container.remove();
	}
});
