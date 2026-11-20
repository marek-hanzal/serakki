// @vitest-environment jsdom
import { act, type KeyboardEvent } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useOverlayFocus } from "~/primitive/ui/useOverlayFocus";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retires saved Escape callbacks on replacement and unmount, and requires a fresh Escape press", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const oldCloseFn = vi.fn();
	const currentCloseFn = vi.fn();
	let latestFn: ((event: KeyboardEvent<HTMLDivElement>) => void) | undefined;
	let forwardFn: typeof latestFn;
	const Probe = ({ onCloseFn }: { readonly onCloseFn: () => void }) => {
		const focus = useOverlayFocus({
			onCloseFn,
		});
		latestFn = focus.onKeyDownFn;
		return (
			<div
				ref={focus.overlayRef}
				data-ui-overlay-layer="modal"
				tabIndex={-1}
				onKeyDown={(event) => forwardFn?.(event)}
			>
				<button>Close</button>
			</div>
		);
	};
	const escapeFn = (repeat = false) => {
		const target = host.querySelector("div");
		if (target === null) throw new Error("Missing input surface");
		return act(() =>
			target.dispatchEvent(
				new globalThis.KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
					repeat,
				}),
			),
		);
	};
	try {
		await act(() => root.render(<Probe onCloseFn={oldCloseFn} />));
		const retiredFn = latestFn;
		await act(() => root.render(<Probe onCloseFn={currentCloseFn} />));
		forwardFn = retiredFn;
		await escapeFn();
		expect(oldCloseFn).not.toHaveBeenCalled();
		forwardFn = latestFn;
		await escapeFn(true);
		expect(currentCloseFn).not.toHaveBeenCalled();
		await escapeFn();
		expect(currentCloseFn).toHaveBeenCalledOnce();
		const unmountedFn = latestFn;
		await act(() =>
			root.render(
				<div onKeyDown={unmountedFn}>
					<button>Successor</button>
				</div>,
			),
		);
		await escapeFn();
		expect(currentCloseFn).toHaveBeenCalledOnce();
	} finally {
		await act(() => root.unmount());
		host.remove();
	}
});
