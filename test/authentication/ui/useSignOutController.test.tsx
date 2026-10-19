// @vitest-environment jsdom
import { act, Component, type PropsWithChildren } from "react";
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
	const root = createRoot(document.createElement("div"), {
		onCaughtError: caughtFn,
	});
	try {
		await act(() =>
			root.render(
				<FailureBoundary>
					<Probe />
				</FailureBoundary>,
			),
		);
		await act(() => controller?.signOutFn());
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0]?.[0]).toEqual(cause);
	} finally {
		await act(() => root.unmount());
	}
});

it("claims sign-out synchronously and lets only an expected failure offer retry", async () => {
	const pending = Effect.runSync(Deferred.make<void, HostedAuthError>());
	const admissionFn = vi.fn();
	let controller: useSignOutController.Output | undefined;
	let rejecting = true;
	const signOutFx = Effect.sync(admissionFn).pipe(
		Effect.andThen(Effect.suspend(() => (rejecting ? Deferred.await(pending) : Effect.void))),
	);
	const Probe = () => {
		controller = useSignOutController({
			signOutFx,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	let first: Promise<void> | undefined;
	try {
		await act(() => root.render(<Probe />));
		await act(() => {
			first = controller?.signOutFn();
			void controller?.signOutFn();
		});
		expect(admissionFn).toHaveBeenCalledOnce();
		expect(controller?.pending).toBe(true);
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
		expect(controller?.pending).toBe(false);
		expect(controller?.failed).toBe(true);
		rejecting = false;
		await act(() => controller?.signOutFn());
		expect(admissionFn).toHaveBeenCalledTimes(2);
		expect(controller?.failed).toBe(false);
		expect(controller?.pending).toBe(false);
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
	let first: Promise<void> | undefined;
	try {
		await act(() => root.render(<Probe requestFx={signOutFx} />));
		await act(() => {
			first = controller?.signOutFn();
		});
		await act(() =>
			root.render(
				<Probe
					key="replacement"
					requestFx={Effect.void}
				/>,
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

it("joins accepted work after retirement and reports its exact late failure once", async () => {
	const ready = Deferred.makeUnsafe<void>();
	const cause = Cause.die(new Error("Accepted persistence defect"));
	const admissionFn = vi.fn();
	const errorFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const signOutFx = Effect.uninterruptible(
		Effect.sync(admissionFn).pipe(
			Effect.andThen(Deferred.await(ready)),
			Effect.andThen(Effect.failCause(cause)),
		),
	);
	let controller: useSignOutController.Output | undefined;
	const Probe = () => {
		controller = useSignOutController({
			signOutFx,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	let pending: Promise<void> | undefined;
	let settled = false;
	try {
		await act(() => root.render(<Probe />));
		const capturedFn = controller?.signOutFn;
		await act(() => {
			pending = capturedFn?.()?.then(() => {
				settled = true;
			});
		});
		expect(admissionFn).toHaveBeenCalledOnce();
		await act(() => root.unmount());
		await capturedFn?.();
		expect(admissionFn).toHaveBeenCalledOnce();
		expect(settled).toBe(false);
		await act(async () => {
			Deferred.succeed(ready, undefined).pipe(Effect.runSync);
			await pending;
		});
		expect(settled).toBe(true);
		expect(errorFn).toHaveBeenCalledExactlyOnceWith(
			"Sign out failed to retire.",
			Cause.combine(cause, Cause.interrupt()),
		);
	} finally {
		Effect.runSync(Deferred.succeed(ready, undefined));
		await pending;
		await act(() => root.unmount());
		errorFn.mockRestore();
	}
});
