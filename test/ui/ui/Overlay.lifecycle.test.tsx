// @vitest-environment jsdom
import { act, useLayoutEffect, useRef, type PropsWithChildren } from "react";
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

it("does not let a newly mounted modal take focus from a confirmation painted above it", async () => {
	const f = mountFn();
	const renderFn = (lower: boolean) =>
		f.renderFn(
			<>
				<Dialog
					key="confirmation"
					layer="confirmation"
				>
					<button data-action="confirm">Confirm</button>
				</Dialog>
				{lower ? (
					<Dialog key="lower">
						<button data-action="lower">Lower</button>
					</Dialog>
				) : null}
			</>,
		);
	await renderFn(false);
	const foreground = controlFn(f.host, "confirm");
	expect(document.activeElement).toBe(foreground);
	await renderFn(true);
	expect(document.activeElement).toBe(foreground);
});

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

it("returns focus to the remaining dialog when the old return control was replaced", async () => {
	const f = mountFn();
	const renderFn = (upper: boolean, revision: number) =>
		f.renderFn(
			<>
				<Dialog key="lower">
					<button
						key={revision}
						data-action="lower"
					>
						Lower {revision}
					</button>
				</Dialog>
				{upper ? (
					<Dialog
						key="upper"
						layer="confirmation"
					>
						<button data-action="upper">Upper</button>
					</Dialog>
				) : null}
			</>,
		);
	await renderFn(false, 0);
	await renderFn(true, 0);
	await renderFn(true, 1);
	await renderFn(false, 1);
	expect(document.activeElement).toBe(controlFn(f.host, "lower"));
});

it("preserves the exact surviving control that opened the foreground confirmation", async () => {
	const f = mountFn();
	const renderFn = (upper: boolean) =>
		f.renderFn(
			<>
				<Dialog key="lower">
					<button data-action="first">First</button>
					<button data-action="opener">Open confirmation</button>
				</Dialog>
				{upper ? (
					<Dialog
						key="upper"
						layer="confirmation"
					>
						<button>Confirm</button>
					</Dialog>
				) : null}
			</>,
		);
	await renderFn(false);
	const opener = controlFn(f.host, "opener");
	opener.focus();
	await renderFn(true);
	await renderFn(false);
	expect(document.activeElement).toBe(opener);
});

it("returns outside the whole retiring nested overlay subtree", async () => {
	const f = mountFn();
	const renderFn = (upper: boolean) =>
		f.renderFn(
			<Dialog>
				<button data-action="lower">Lower</button>
				{upper ? (
					<Dialog layer="confirmation">
						<button data-action="upper">Upper</button>
					</Dialog>
				) : null}
			</Dialog>,
		);
	await renderFn(false);
	await renderFn(true);
	expect(document.activeElement).toBe(controlFn(f.host, "upper"));
	await f.renderFn(null);
	expect(document.activeElement).toBe(f.origin);
});

it("does not steal a destination field's layout focus when the old dialog unmounts", async () => {
	const f = mountFn();
	const Destination = () => {
		const ref = useRef<HTMLInputElement>(null);
		useLayoutEffect(() => {
			ref.current?.focus();
		}, []);
		return (
			<input
				ref={ref}
				data-ui="DestinationField"
			/>
		);
	};
	await f.renderFn(
		<Dialog>
			<button data-action="old">Old</button>
		</Dialog>,
	);
	await f.renderFn(<Destination />);
	expect(document.activeElement).toBe(f.host.querySelector("input"));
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
