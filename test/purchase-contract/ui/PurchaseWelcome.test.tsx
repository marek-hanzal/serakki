// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import type { PurchaseContractNoticeSchema } from "~/purchase-contract/schema/PurchaseContractNoticeSchema";
import { usePurchaseWelcomeController } from "~/purchase-contract/ui/usePurchaseWelcomeController";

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
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const fixtureFn = () => {
	calls.readFn.mockReset().mockResolvedValue([]);
	calls.acknowledgeFn.mockReset().mockResolvedValue(null);
	const registry = AtomRegistry.make();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const initial = [
		notice,
	];
	const frames = new Map<number, FrameRequestCallback>();
	const observers: (() => void)[] = [];
	let frame = 0;
	let visibility: DocumentVisibilityState = "visible";
	let bounds = new DOMRect(0, 0, 400, 100);
	let current: usePurchaseWelcomeController.Output | undefined;
	vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => bounds);
	vi.stubGlobal("requestAnimationFrame", (callbackFn: FrameRequestCallback) => {
		const id = ++frame;
		frames.set(id, callbackFn);
		return id;
	});
	vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(callbackFn: () => void) {
				observers.push(callbackFn);
			}
			observe() {}
			disconnect() {}
		},
	);
	function Probe({
		notices,
		shown,
	}: {
		readonly notices: readonly PurchaseContractNoticeSchema.Type[];
		readonly shown: boolean;
	}) {
		current = usePurchaseWelcomeController({
			notices,
		});
		return shown ? (
			<div ref={current.noticeElementFn}>Original document availability</div>
		) : null;
	}
	return {
		observerFn: () => {
			const callbackFn = observers.at(-1);
			return () => act(() => callbackFn?.());
		},
		get current() {
			return current;
		},
		renderFn: (auth: ReturnType<typeof accountFn>, notices = initial, shown = true) =>
			act(() => {
				root.render(
					<RegistryContext value={registry}>
						<MyAuthContext value={auth}>
							<Probe
								notices={notices}
								shown={shown}
							/>
						</MyAuthContext>
					</RegistryContext>,
				);
			}),
		frameFn: () =>
			act(() => {
				const callbacks = [
					...frames.values(),
				];
				frames.clear();
				for (const callbackFn of callbacks) callbackFn(0);
			}),
		visibilityFn: (value: DocumentVisibilityState) =>
			act(() => {
				visibility = value;
				document.dispatchEvent(new Event("visibilitychange"));
			}),
		boundsFn: (value: DOMRect) =>
			act(() => {
				bounds = value;
				window.dispatchEvent(new Event("resize"));
			}),
		elementVisibilityFn: (value: string) =>
			act(() => {
				const element = container.firstElementChild;
				if (!(element instanceof HTMLElement)) throw new Error("Notice is not mounted.");
				element.style.visibility = value;
				window.dispatchEvent(new Event("resize"));
			}),
		async disposeFn() {
			await act(() => root.unmount());
			registry.dispose();
			container.remove();
		},
	};
};

it("records only a painted visible document notice and keeps a failed or unsettled write retryable", async () => {
	const fixture = fixtureFn();
	const auth = accountFn("owner");
	const read = Promise.withResolvers<[]>();
	try {
		await fixture.renderFn(auth, undefined, false);
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		await fixture.renderFn(auth);
		await fixture.visibilityFn("hidden");
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		await fixture.boundsFn(new DOMRect(0, window.innerHeight + 1, 400, 100));
		await fixture.visibilityFn("visible");
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		await fixture.boundsFn(new DOMRect(0, 0, 0, 0));
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		await fixture.elementVisibilityFn("hidden");
		await fixture.boundsFn(new DOMRect(0, 0, 400, 100));
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		calls.acknowledgeFn.mockRejectedValueOnce(new Error("Unavailable"));
		await fixture.elementVisibilityFn("visible");
		await fixture.frameFn();
		expect(calls.acknowledgeFn).not.toHaveBeenCalled();
		await fixture.frameFn();
		expect(fixture.current?.failed).toBe(true);
		expect(fixture.current?.ready).toBe(false);
		const retiredObserverFn = fixture.observerFn();
		await retiredObserverFn();
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(1);
		expect(calls.acknowledgeFn.mock.lastCall?.[0]).toMatchObject({
			data: {
				id: notice.id,
				sha256: notice.sha256,
			},
			fetch: auth.fetchFn,
		});
		calls.readFn.mockReturnValueOnce(read.promise);
		await act(() => fixture.current?.retryFn());
		expect(fixture.current?.ready).toBe(false);
		await act(() => read.resolve([]));
		expect(fixture.current?.ready).toBe(true);
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(2);
		await retiredObserverFn();
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(2);
	} finally {
		await fixture.disposeFn();
	}
});

it("retires the exact account's write, frames and retained retry without publishing its late success", async () => {
	const fixture = fixtureFn();
	const a = accountFn("a"),
		b = accountFn("b");
	const next = [
		{
			...notice,
			id: "cs_next",
			sha256: "b".repeat(64),
		},
	];
	const write = Promise.withResolvers<null>();
	const displayed = [
		notice,
		{
			...notice,
			id: "cs_second",
		},
	];
	calls.acknowledgeFn
		.mockResolvedValueOnce(null)
		.mockRejectedValueOnce(new Error("Unavailable"));
	try {
		await fixture.renderFn(a, displayed);
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(2);
		expect(fixture.current?.failed).toBe(true);
		const retiredFn = fixture.current?.retryFn;
		calls.acknowledgeFn.mockReturnValueOnce(write.promise);
		await act(() => fixture.current?.retryFn());
		const signal = calls.acknowledgeFn.mock.lastCall?.[0]?.signal;
		await fixture.renderFn(b, next);
		expect(signal?.aborted).toBe(true);
		await act(() => {
			write.resolve(null);
			retiredFn?.();
		});
		expect(fixture.current?.notices).toEqual(next);
		expect(fixture.current?.ready).toBe(false);
		expect(calls.acknowledgeFn).toHaveBeenCalledTimes(3);
		expect(calls.readFn).not.toHaveBeenCalled();
		await fixture.frameFn();
		await fixture.frameFn();
		expect(calls.acknowledgeFn.mock.lastCall?.[0]).toMatchObject({
			data: {
				id: next[0].id,
				sha256: next[0].sha256,
			},
			fetch: b.fetchFn,
		});
		expect(fixture.current?.ready).toBe(true);
	} finally {
		await fixture.disposeFn();
	}
});
