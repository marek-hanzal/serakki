// @vitest-environment jsdom
// @vitest-environment jsdom
import { act, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Overlay } from "~/ui/ui/Overlay";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const mountFn = () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const origin = document.createElement("button");
	document.body.append(origin);
	origin.focus();
	cleanups.push(async () => {
		await act(() => root.unmount());
		host.remove();
		origin.remove();
	});
	return {
		host,
		origin,
		renderFn: (view: React.ReactNode) => act(() => root.render(view)),
	};
};
const Dialog = ({
	children,
	onCloseFn = () => {},
	layer = "modal",
}: PropsWithChildren<{
	readonly onCloseFn?: () => void;
	readonly layer?: "modal" | "confirmation";
}>) => (
	<Overlay
		layer={layer}
		onCloseFn={onCloseFn}
	>
		{children}
	</Overlay>
);
const controlFn = (host: HTMLElement, name: string) => {
	const element = host.querySelector(`[data-action="${name}"]`);
	if (!(element instanceof HTMLButtonElement)) throw new Error(`Missing ${name}`);
	return element;
};

it("keeps foreground focus and Escape ownership when a covered dialog retires", async () => {
	const f = mountFn();
	const lowerCloseFn = vi.fn();
	const upperCloseFn = vi.fn();
	const renderFn = (lower: boolean, upper: boolean) =>
		f.renderFn(
			<>
				{lower ? (
					<Dialog
						key="lower"
						onCloseFn={lowerCloseFn}
					>
						<button data-action="lower">Lower</button>
					</Dialog>
				) : null}
				{upper ? (
					<Dialog
						key="upper"
						layer="confirmation"
						onCloseFn={upperCloseFn}
					>
						<button data-action="upper">Upper</button>
					</Dialog>
				) : null}
			</>,
		);
	await renderFn(true, false);
	await renderFn(true, true);
	const foreground = controlFn(f.host, "upper");
	await renderFn(false, true);
	expect(document.activeElement).toBe(foreground);
	await act(() =>
		foreground.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(upperCloseFn).toHaveBeenCalledOnce();
	expect(lowerCloseFn).not.toHaveBeenCalled();
});

it("absorbs covered-dialog Escape without closing it or leaking the event to the page", async () => {
	const f = mountFn();
	const lowerCloseFn = vi.fn();
	const upperCloseFn = vi.fn();
	const pageFn = vi.fn();
	await f.renderFn(
		<div onKeyDown={pageFn}>
			<Dialog onCloseFn={lowerCloseFn}>
				<button data-action="lower">Lower</button>
			</Dialog>
			<Dialog
				layer="confirmation"
				onCloseFn={upperCloseFn}
			>
				<button data-action="upper">Upper</button>
			</Dialog>
		</div>,
	);
	await act(() =>
		controlFn(f.host, "lower").dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(lowerCloseFn).not.toHaveBeenCalled();
	expect(upperCloseFn).not.toHaveBeenCalled();
	expect(pageFn).not.toHaveBeenCalled();
});
