// @vitest-environment jsdom
import { act, Component, type PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Cause, Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { useSignOutController } from "~/authentication/ui/useSignOutController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}

it.each([
	Cause.die(new Error("Logout defect")),
	Cause.interrupt(),
	Cause.combine(
		Cause.fail(
			new HostedAuthError({
				reason: "unavailable",
			}),
		),
		Cause.interrupt(),
	),
])("preserves a nonrecoverable logout Cause at the mounted boundary: %s", async (cause) => {
	let controller: useSignOutController.Output | undefined;
	const Probe = () => {
		controller = useSignOutController({
			signOutFx: Effect.failCause(cause),
		});
		return null;
	};
	const caughtFn = vi.fn();
	const queryClient = new QueryClient();
	const root = createRoot(document.createElement("div"), {
		onCaughtError: caughtFn,
	});
	try {
		await act(() =>
			root.render(
				<QueryClientProvider client={queryClient}>
					<FailureBoundary>
						<Probe />
					</FailureBoundary>
				</QueryClientProvider>,
			),
		);
		await act(() => controller?.signOutFn());
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(caughtFn).toHaveBeenCalledOnce();
		});
		expect(caughtFn.mock.calls[0]?.[0]).toEqual(cause);
	} finally {
		await act(() => root.unmount());
	}
});

it("claims sign-out synchronously and lets only an expected failure offer retry", async () => {
	const pending = Effect.runSync(Deferred.make<void, HostedAuthError>());
	const admissionFn = vi.fn();
	let controller: useSignOutController.Output | undefined;
	const signOutFx = Effect.sync(admissionFn).pipe(Effect.andThen(Deferred.await(pending)));
	const Probe = () => {
		controller = useSignOutController({
			signOutFx,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const queryClient = new QueryClient();
	let first: Promise<void> | undefined;
	try {
		await act(() =>
			root.render(
				<QueryClientProvider client={queryClient}>
					<Probe />
				</QueryClientProvider>,
			),
		);
		await act(() => {
			first = controller?.signOutFn();
			void controller?.signOutFn();
		});
		expect(admissionFn).toHaveBeenCalledOnce();
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(controller?.pending).toBe(true);
		});
		await act(async () => {
			Effect.runSync(
				Deferred.fail(
					pending,
					new HostedAuthError({
						reason: "unavailable",
					}),
				),
			);
			await first;
		});
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(controller?.pending).toBe(false);
			expect(controller?.failed).toBe(true);
		});
	} finally {
		await act(() => root.unmount());
	}
});

it("retires pending sign-out before its late success can reach a replacement", async () => {
	let resolveFn: (() => void) | undefined;
	let signal: AbortSignal | undefined;
	let controller: useSignOutController.Output | undefined;
	const signOutFx = Effect.tryPromise({
		try: (requestSignal) => {
			signal = requestSignal;
			return new Promise<void>((resolve) => {
				resolveFn = resolve;
			});
		},
		catch: () =>
			new HostedAuthError({
				reason: "unavailable",
			}),
	});
	const Probe = ({ requestFx }: { readonly requestFx: Effect.Effect<void, HostedAuthError> }) => {
		controller = useSignOutController({
			signOutFx: requestFx,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const queryClient = new QueryClient();
	let first: Promise<void> | undefined;
	try {
		await act(() =>
			root.render(
				<QueryClientProvider client={queryClient}>
					<Probe requestFx={signOutFx} />
				</QueryClientProvider>,
			),
		);
		await act(() => {
			first = controller?.signOutFn();
		});
		await act(() =>
			root.render(
				<QueryClientProvider client={queryClient}>
					<Probe
						key="replacement"
						requestFx={Effect.void}
					/>
				</QueryClientProvider>,
			),
		);
		expect(signal?.aborted).toBe(true);
		await act(async () => {
			resolveFn?.();
			await first;
		});
		expect(controller?.failed).toBe(false);
		expect(controller?.pending).toBe(false);
	} finally {
		await act(() => root.unmount());
	}
});
