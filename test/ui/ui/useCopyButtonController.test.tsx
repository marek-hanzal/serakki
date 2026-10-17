// @vitest-environment jsdom

import { act, Component, type PropsWithChildren } from "react";
import { Cause, Effect, Layer } from "effect";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCopyButtonController } from "~/ui/ui/useCopyButtonController";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Clipboard } from "~/clipboard/service/Clipboard";

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(Clipboard, {
				writeTextFx: (value) => writeTextFx(value),
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

let root: Root;
let container: HTMLDivElement;
let controller: useCopyButtonController.Output;
const writeTextFn = vi.fn<(value: string) => Promise<void>>();
const writeTextFx = vi.fn<Clipboard["writeTextFx"]>();

const Probe = ({ value }: { readonly value: string }) => {
	controller = useCopyButtonController({
		value,
	});
	return null;
};

const renderFn = async (value: string) => {
	await act(async () => root.render(<Probe value={value} />));
};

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

beforeEach(() => {
	vi.useFakeTimers();
	writeTextFn.mockReset().mockResolvedValue(undefined);
	writeTextFx.mockReset().mockImplementation((value) =>
		Effect.tryPromise({
			try: () => writeTextFn(value),
			catch: (cause) => cause,
		}),
	);
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("useCopyButtonController", () => {
	it.each([
		Cause.die(new Error("Clipboard defect")),
		Cause.interrupt(),
		Cause.combine(
			Cause.fail(new Error("Clipboard unavailable")),
			Cause.die(new Error("Clipboard defect")),
		),
	])(
		"preserves a nonrecoverable clipboard Cause at the mounted render boundary: %s",
		async (cause) => {
			writeTextFx.mockReturnValue(Effect.failCause(cause));
			const caughtFn = vi.fn();
			await act(async () => root.unmount());
			root = createRoot(container, {
				onCaughtError: caughtFn,
			});
			await act(async () =>
				root.render(
					<FailureBoundary>
						<Probe value="item-id" />
					</FailureBoundary>,
				),
			);
			await act(async () => controller.copyFn());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toEqual(cause);
			expect(vi.getTimerCount()).toBe(0);
		},
	);
	it("restarts the three-second confirmation after another successful copy", async () => {
		await renderFn("item-id");
		await act(async () => controller.copyFn());
		expect(writeTextFn).toHaveBeenLastCalledWith("item-id");
		expect(controller.copied).toBe(true);
		await act(async () => vi.advanceTimersByTime(2_000));
		await act(async () => controller.copyFn());
		await act(async () => vi.advanceTimersByTime(2_999));
		expect(controller.copied).toBe(true);
		await act(async () => vi.advanceTimersByTime(1));
		expect(controller.copied).toBe(false);
	});

	it("ignores an old write completing after a newer copy failed and permits retry", async () => {
		let resolveOldFn: () => void = () => undefined;
		writeTextFn.mockImplementationOnce(
			() =>
				new Promise<void>((resolveFn) => {
					resolveOldFn = resolveFn;
				}),
		);
		await renderFn("item-id");
		let oldWrite: Promise<void> | undefined;
		await act(async () => {
			oldWrite = controller.copyFn();
		});
		expect(controller.copied).toBe(false);
		writeTextFn.mockRejectedValueOnce(new Error("Clipboard unavailable"));
		await act(async () => controller.copyFn());
		await act(async () => {
			resolveOldFn();
			await oldWrite;
		});
		expect(controller.copied).toBe(false);
		expect(controller.error).toBe("Clipboard unavailable");
		expect(vi.getTimerCount()).toBe(0);
		await act(async () => controller.copyFn());
		expect(controller.copied).toBe(true);
		expect(controller.error).toBeUndefined();
	});

	it("settles a newer successful copy while an older native write is still pending", async () => {
		let resolveOldFn: () => void = () => undefined;
		writeTextFn.mockImplementationOnce(
			() =>
				new Promise<void>((resolveFn) => {
					resolveOldFn = resolveFn;
				}),
		);
		await renderFn("item-id");
		let oldWrite: Promise<void> | undefined;
		await act(async () => {
			oldWrite = controller.copyFn();
		});
		await act(async () => controller.copyFn());
		expect(controller.copied).toBe(true);
		expect(writeTextFn).toHaveBeenCalledTimes(2);
		await act(async () => vi.advanceTimersByTime(2_000));
		await act(async () => {
			resolveOldFn();
			await oldWrite;
		});
		await act(async () => vi.advanceTimersByTime(1_000));
		expect(controller.copied).toBe(false);
	});

	it("ignores an obsolete native defect without replacing the newer successful feedback", async () => {
		let rejectOldFn: ((cause: Error) => void) | undefined;
		writeTextFx.mockImplementationOnce(() =>
			Effect.promise(
				() =>
					new Promise<void>((_resolveFn, rejectFn) => {
						rejectOldFn = rejectFn;
					}),
			),
		);
		await renderFn("item-id");
		let oldWrite: Promise<void> | undefined;
		await act(async () => {
			oldWrite = controller.copyFn();
		});
		await act(async () => controller.copyFn());
		expect(controller.copied).toBe(true);
		await act(async () => {
			rejectOldFn?.(new Error("Obsolete clipboard defect"));
			await oldWrite;
		});
		expect(controller.copied).toBe(true);
		expect(controller.error).toBeUndefined();
		expect(vi.getTimerCount()).toBe(1);
		await act(async () => vi.advanceTimersByTime(3_000));
		expect(controller.copied).toBe(false);
	});

	it("clears feedback on value change and ignores writes settling after replacement or unmount", async () => {
		await renderFn("item-id");
		await act(async () => controller.copyFn());
		await renderFn("item-uid");
		expect(controller.copied).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
		let resolveWriteFn: () => void = () => undefined;
		writeTextFn.mockImplementation(
			() =>
				new Promise<void>((resolveFn) => {
					resolveWriteFn = resolveFn;
				}),
		);
		let pending: Promise<void> | undefined;
		await act(async () => {
			pending = controller.copyFn();
		});
		expect(writeTextFn).toHaveBeenLastCalledWith("item-uid");
		await renderFn("successor-uid");
		await act(async () => {
			resolveWriteFn();
			await pending;
		});
		expect(controller.copied).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
		await act(async () => {
			pending = controller.copyFn();
		});
		await act(async () => root.render(null));
		await act(async () => {
			resolveWriteFn();
			await pending;
		});
		expect(vi.getTimerCount()).toBe(0);
	});
});
