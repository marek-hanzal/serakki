// @vitest-environment jsdom
import { act, forwardRef, useEffect, type HTMLAttributes } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ItemDetailScene } from "~/item-detail/ui/ItemDetailScene";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(
	(): {
		uid: string;
		finishExitFns: Array<() => void>;
		alignments: string[];
	} => ({
		uid: "A",
		finishExitFns: [],
		alignments: [],
	}),
);
// Keep real presence ownership; release the outgoing DOM only at explicit animation settlement.
vi.mock("motion/react", async (importOriginal) => {
	const original = await importOriginal<typeof import("motion/react")>();
	return {
		...original,
		motion: {
			div: forwardRef<
				HTMLDivElement,
				HTMLAttributes<HTMLDivElement> & {
					initial?: unknown;
					animate?: unknown;
					exit?: unknown;
					transition?: unknown;
				}
			>(function MotionDiv(
				{
					initial: _initial,
					animate: _animate,
					exit: _exit,
					transition: _transition,
					...props
				},
				ref,
			) {
				const [present, finishExitFn] = original.usePresence();
				useEffect(() => {
					if (!present && finishExitFn !== undefined)
						state.finishExitFns.push(finishExitFn);
				}, [
					present,
					finishExitFn,
				]);
				return (
					<div
						{...props}
						ref={ref}
					/>
				);
			}),
		},
	};
});
vi.mock("~/item-detail/ui/useItemDetailSceneController", () => ({
	useItemDetailSceneController: (): useItemDetailSceneController.Output => ({
		stale: false,
		detail: {
			itemUid: state.uid,
			title: state.uid,
			description: "",
			sourceUrl: "artwork",
			ui: "default",
			canMake: false,
			lines: [
				{
					uid: "manual",
					title: "Work",
					runtimeMs: 1000,
					input: [],
					rules: [],
					trigger: "manual",
					weight: 1,
					default: false,
					show: true,
					enable: true,
				},
			],
			disabledLineUids: [],
			lineBlockingHints: {},
			materialVisualAvailableLineUids: [],
			playReadyLineUids: [],
			defaultLineDisabled: true,
			defaultLinePlayReady: false,
			defaultLineAutofillCovered: false,
		},
	}),
}));
vi.mock("~/item-detail/ui/ItemInfo", () => ({
	ItemInfo: () => <div>Item information</div>,
}));
vi.mock("~/item-detail/ui/ItemLines", () => ({
	ItemLines: ({ ownerItemId }: { ownerItemId: string }) => (
		<section
			data-ui="ItemLines"
			data-owner={ownerItemId}
		/>
	),
}));

const cleanups: Array<() => Promise<void>> = [];
beforeEach(() => {
	state.uid = "A";
	state.finishExitFns.length = 0;
	state.alignments.length = 0;
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
		],
	});
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
		this: HTMLElement,
	) {
		if (this.dataset.ui === "ItemDetailPanel") return new DOMRect(0, 40, 640, 480);
		if (this.dataset.ui !== "ItemLines") return new DOMRect();
		const owner = this.dataset.owner ?? "";
		state.alignments.push(owner);
		const panel = this.closest<HTMLElement>('[data-ui="ItemDetailPanel"]');
		return new DOMRect(0, 40 + (owner === "A" ? 300 : 700) - (panel?.scrollTop ?? 0), 640, 200);
	});
});
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.restoreAllMocks();
	vi.useRealTimers();
});
const mountFn = async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	const renderFn = async (uid = "A", disabled = false) => {
		state.uid = uid;
		await act(async () =>
			root.render(
				<ItemDetailScene
					disabled={disabled}
					target={{
						kind: "runtime",
						itemId: uid,
						origin: null,
					}}
				/>,
			),
		);
	};
	await renderFn();
	const panel = host.querySelector<HTMLElement>('[data-ui="ItemDetailPanel"]');
	if (panel === null) throw new Error("Missing shared Detail scroll panel.");
	return {
		host,
		panel,
		renderFn,
	};
};
const advanceFn = async (ms: number) => {
	await act(async () => vi.advanceTimersByTime(ms));
};
const finishExitFn = async () => {
	const completeFn = state.finishExitFns.shift();
	if (completeFn === undefined) throw new Error("Missing retained exit.");
	await act(async () => completeFn());
};

it("preserves manual scroll across live updates and an abandoned replacement of the same content", async () => {
	const f = await mountFn();
	expect(f.panel.scrollTop).toBe(300);
	f.panel.scrollTop = 90;
	await f.renderFn();
	await f.renderFn("B");
	await advanceFn(100);
	await f.renderFn("A");
	await advanceFn(200);
	expect(f.panel.scrollTop).toBe(90);
	expect(state.alignments).toEqual([
		"A",
	]);
});

it("aligns the incoming Default only after retained outgoing content has finished its exit", async () => {
	const f = await mountFn();
	f.panel.scrollTop = 90;
	await f.renderFn("B");
	await advanceFn(200);
	expect(
		f.host.querySelector('[data-ui="ItemDetailContent"]')?.getAttribute("data-ui-present"),
	).toBe("false");
	expect(f.panel.scrollTop).toBe(90);
	expect(state.alignments).toEqual([
		"A",
	]);
	await finishExitFn();
	expect(f.host.querySelector('[data-owner="B"]')).not.toBeNull();
	expect(f.panel.scrollTop).toBe(700);
	expect(state.alignments).toEqual([
		"A",
		"B",
	]);
});

it("does not scroll a replacement that mounts while the outer Detail is already closing", async () => {
	const f = await mountFn();
	f.panel.scrollTop = 90;
	await f.renderFn("B");
	await advanceFn(150);
	await f.renderFn("B", true);
	await advanceFn(50);
	await advanceFn(120);
	await finishExitFn();
	expect(f.host.querySelector('[data-owner="B"]')).not.toBeNull();
	expect(f.host.querySelector('[data-ui="ItemDetailContent"]')?.hasAttribute("inert")).toBe(true);
	expect(f.panel.scrollTop).toBe(90);
	expect(state.alignments).toEqual([
		"A",
	]);
});
