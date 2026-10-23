// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { useMailSubscriptionsController } from "~/mail-subscription/ui/useMailSubscriptionsController";

const requests = vi.hoisted(() => ({
	readFn: vi.fn(),
	changeFn: vi.fn(),
}));
vi.mock("~/mail-subscription/serverfn/readMailSubscriptionsFn", () => ({
	readMailSubscriptionsFn: requests.readFn,
}));
vi.mock("~/mail-subscription/serverfn/changeMailSubscriptionFn", () => ({
	changeMailSubscriptionFn: requests.changeFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains confirmed choices and retries only the failed category while retired account callbacks cannot act", async () => {
	const first: BrowserAuth = {
		user: {
			id: "account-a",
			email: "a@example.test",
		},
		fetchFn: vi.fn(),
		isRevokedFn: () => false,
		signOutFx: Effect.void,
	};
	const second: BrowserAuth = {
		...first,
		user: {
			id: "account-b",
			email: "b@example.test",
		},
		fetchFn: vi.fn(),
	};
	let output: useMailSubscriptionsController.Output | undefined;
	const Probe = ({ auth }: { readonly auth: BrowserAuth }) => {
		output = useMailSubscriptionsController({
			auth,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	requests.readFn
		.mockResolvedValue([
			"free-dlc",
		])
		.mockRejectedValueOnce(
			new Response(null, {
				status: 503,
			}),
		);
	const pending = Promise.withResolvers<string[]>();
	requests.changeFn.mockReturnValueOnce(pending.promise).mockResolvedValue([
		"free-dlc",
		"release",
	]);
	try {
		await act(() => root.render(<Probe auth={first} />));
		expect(output?.status).toBe("read-error");
		expect(requests.readFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
		const staleReadRetryFn = output?.retryFn;
		await act(() => output?.retryFn());
		expect(output?.subscriptions).toEqual([
			"free-dlc",
		]);
		const staleFn = output?.changeFn;
		await act(() => {
			output?.changeFn({
				category: "release",
				subscribed: true,
			});
			output?.changeFn({
				category: "all",
				subscribed: true,
			});
		});
		expect(requests.changeFn).toHaveBeenCalledOnce();
		expect(output?.status).toBe("saving");
		expect(output?.subscriptions).toEqual([
			"free-dlc",
		]);
		await act(() =>
			pending.reject(
				new Response(null, {
					status: 503,
				}),
			),
		);
		expect(output?.status).toBe("save-error");
		expect(requests.changeFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
		expect(output?.subscriptions).toEqual([
			"free-dlc",
		]);
		const staleRetryFn = output?.retryFn;
		const staleReloadFn = output?.reloadFn;
		await act(() => output?.retryFn());
		expect(requests.changeFn.mock.calls[1]?.[0].data).toEqual({
			category: "release",
			subscribed: true,
		});
		expect(output?.status).toBe("saved");
		requests.changeFn.mockRejectedValueOnce(
			new Response(null, {
				status: 503,
			}),
		);
		await act(() =>
			output?.changeFn({
				category: "paid-dlc",
				subscribed: true,
			}),
		);
		expect(output?.status).toBe("save-error");
		await act(() => staleReloadFn?.());
		expect(requests.readFn).toHaveBeenCalledTimes(2);
		await act(() => {
			staleReadRetryFn?.();
			staleRetryFn?.();
		});
		expect(requests.changeFn).toHaveBeenCalledTimes(3);
		expect(output?.status).toBe("save-error");
		requests.changeFn.mockResolvedValueOnce([
			"free-dlc",
			"release",
			"paid-dlc",
		]);
		await act(() => {
			output?.retryFn();
			output?.retryFn();
		});
		expect(requests.changeFn).toHaveBeenCalledTimes(4);
		expect(requests.changeFn.mock.calls[3]?.[0].data).toEqual({
			category: "paid-dlc",
			subscribed: true,
		});
		expect(output?.status).toBe("saved");
		const late = Promise.withResolvers<string[]>();
		requests.changeFn.mockReturnValueOnce(late.promise);
		await act(() =>
			output?.changeFn({
				category: "free-dlc",
				subscribed: false,
			}),
		);
		const signal: AbortSignal = requests.changeFn.mock.calls[4]?.[0].signal;
		requests.readFn.mockResolvedValueOnce([]);
		await act(() => root.render(<Probe auth={second} />));
		expect(signal.aborted).toBe(true);
		await act(() => {
			staleFn?.({
				category: "all",
				subscribed: true,
			});
			late.resolve([
				"release",
			]);
		});
		expect(requests.changeFn).toHaveBeenCalledTimes(5);
		expect(output?.subscriptions).toEqual([]);
	} finally {
		await act(() => root.unmount());
	}
});
