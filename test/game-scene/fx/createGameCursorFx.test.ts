import { BoardEdgePanEvent } from "~/game-scene/constant/BoardEdgePanEvent";
import { BoardPanEvent } from "~/game-scene/constant/BoardPanEvent";
// @vitest-environment jsdom
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";

import { createGameCursorFx } from "~/game-scene/fx/createGameCursorFx";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { ItemDropPendingEvent } from "~/tile-interaction/constant/ItemDropPendingEvent";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

afterEach(() => {
	vi.restoreAllMocks();
	Reflect.deleteProperty(document, "elementFromPoint");
	document.body.replaceChildren();
});

it("anchors cursor hotspots through pan and Item drag signals, captured gestures and shell retirement", async () => {
	const registry = AtomRegistry.make();
	const host = document.createElement("main");
	const canvas = document.createElement("canvas");
	const button = document.createElement("button");
	host.append(canvas, button);
	document.body.append(host);
	let hit: Element = canvas;
	Object.defineProperty(document, "elementFromPoint", {
		configurable: true,
		value: () => hit,
	});
	vi.spyOn(host, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 800));
	vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(64);
	vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(function (
		this: HTMLImageElement,
	) {
		queueMicrotask(() => this.dispatchEvent(new Event("load")));
	});
	const cursor = await Effect.runPromise(
		createGameCursorFx({
			host,
			game: {
				config: prepareGameConfigFn({
					...studioTestConfig,
					cursors: {
						drag: {
							artwork: "drag-artwork",
							hotspotX: 30,
							hotspotY: 20,
						},
						pan: {
							artwork: "pan-artwork",
							hotspotX: 50,
							hotspotY: 50,
						},
						default: {
							artwork: "item-water",
							hotspotX: 25,
							hotspotY: 50,
						},
					},
				}),
				getResourceUrlFn: () => "/cursor.avif",
			},
		}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
	);
	const image = document.querySelector('[data-ui="GameCursor"]');
	if (!(image instanceof HTMLElement)) throw new Error("The cursor anchor did not mount.");
	const normal = image.querySelector('[data-cursor-slot="default"]');
	const pan = image.querySelector('[data-cursor-slot="pan"]');
	const drag = image.querySelector('[data-cursor-slot="drag"]');
	if (
		!(normal instanceof HTMLImageElement) ||
		!(pan instanceof HTMLImageElement) ||
		!(drag instanceof HTMLImageElement)
	)
		throw new Error("Cursor artwork did not mount.");
	const stopGestureFn = (event: Event) => event.stopImmediatePropagation();
	window.addEventListener("pointermove", stopGestureFn, true);
	const moveFn = (x: number, y: number, target: HTMLElement = canvas, type = "pointermove") => {
		hit = target;
		const event = new MouseEvent(type, {
			bubbles: true,
			clientX: x,
			clientY: y,
		});
		Object.defineProperty(event, "pointerType", {
			value: "mouse",
		});
		target.dispatchEvent(event);
	};
	try {
		moveFn(100, 120);
		expect(image.hidden).toBe(false);
		expect(image.style.transform).toBe("translate3d(-92px, -72px, 0)");
		expect(normal.style.transform).toBe("translate3d(84px, 72px, 0)");
		canvas.dispatchEvent(
			new CustomEvent(ItemHoverEvent, {
				bubbles: true,
				detail: "grab",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("grab");
		canvas.dispatchEvent(
			new CustomEvent(ItemHoverEvent, {
				bubbles: true,
				detail: "queue",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("queue");
		canvas.dispatchEvent(
			new CustomEvent(ItemHoverEvent, {
				bubbles: true,
				detail: "wait",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("wait");
		canvas.dispatchEvent(
			new CustomEvent(ItemHoverEvent, {
				bubbles: true,
				detail: "action",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("action");
		canvas.dispatchEvent(
			new CustomEvent(BoardEdgePanEvent, {
				bubbles: true,
				detail: "right",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("edge-right");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: "move",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("drag");
		expect(drag.style.transform).toBe("translate3d(81.6px, 86.4px, 0)");
		canvas.dispatchEvent(
			new CustomEvent(BoardPanEvent, {
				bubbles: true,
				detail: true,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("pan");
		expect(pan.style.transform).toBe("translate3d(72px, 72px, 0)");
		moveFn(180, 190);
		expect(image.style.transform).toBe("translate3d(-12px, -2px, 0)");
		canvas.dispatchEvent(
			new CustomEvent(BoardPanEvent, {
				bubbles: true,
				detail: false,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("drag");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: null,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("edge-right");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: "interaction",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("drag-apply-receive");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: "swap",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("drag-swap");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: "reject",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("blocked");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: null,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("edge-right");
		canvas.dispatchEvent(
			new CustomEvent(BoardEdgePanEvent, {
				bubbles: true,
				detail: null,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("action");
		canvas.dispatchEvent(
			new CustomEvent(ItemHoverEvent, {
				bubbles: true,
				detail: null,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("default");
		const pendingDropFn = (pending: boolean) =>
			canvas.dispatchEvent(
				new CustomEvent(ItemDropPendingEvent, {
					bubbles: true,
					detail: pending,
				}),
			);
		pendingDropFn(true);
		expect(image.dataset.cursorSlot).toBe("wait");
		canvas.dispatchEvent(
			new CustomEvent<ItemDragEvent.Detail>(ItemDragEvent, {
				bubbles: true,
				detail: "drag",
			}),
		);
		expect(image.dataset.cursorSlot).toBe("drag");
		canvas.dispatchEvent(
			new CustomEvent(ItemDragEvent, {
				bubbles: true,
				detail: null,
			}),
		);
		expect(image.dataset.cursorSlot).toBe("wait");
		moveFn(200, 220, button);
		expect(image.dataset.cursorSlot).toBe("action");
		pendingDropFn(false);
		expect(image.hidden).toBe(false);
		expect(image.style.transform).toBe("translate3d(8px, 28px, 0)");
		canvas.dataset.uiBoardTransition = "true";
		await Promise.resolve();
		expect(image.hidden).toBe(true);
		expect(document.documentElement.style.getPropertyValue("--ak-board-cursor-visible")).toBe(
			"0",
		);
		moveFn(210, 230, button);
		expect(image.hidden).toBe(true);
		delete canvas.dataset.uiBoardTransition;
		await Promise.resolve();
		expect(image.hidden).toBe(false);
		expect(image.style.transform).toBe("translate3d(18px, 38px, 0)");
		host.dataset.uiCursorScope = "wait";
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("wait");
		delete host.dataset.uiCursorScope;
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("action");
		button.disabled = true;
		button.dataset.uiCursor = "wait";
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("wait");
		button.removeAttribute("data-ui-cursor");
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("blocked");
		button.disabled = false;
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("action");
		const row = document.createElement("article");
		row.dataset.uiCursor = "not-allowed";
		row.append(button);
		host.append(row);
		moveFn(200, 220, row);
		expect(image.dataset.cursorSlot).toBe("blocked");
		moveFn(200, 220, button);
		expect(image.dataset.cursorSlot).toBe("action");
		row.setAttribute("inert", "");
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("blocked");
		row.removeAttribute("inert");
		row.dataset.uiCursor = "pointer";
		moveFn(200, 220, row);
		expect(image.dataset.cursorSlot).toBe("action");
		row.dataset.uiCursor = "back";
		row.dataset.uiCursorScope = "wait";
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("back");
		moveFn(200, 220, button);
		expect(image.dataset.cursorSlot).toBe("wait");
		delete row.dataset.uiCursorScope;
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("action");
		const padding = document.createElement("div");
		row.append(padding);
		moveFn(200, 220, padding);
		expect(image.dataset.cursorSlot).toBe("default");
		moveFn(200, 220, row);
		row.dataset.uiCursor = "default";
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("default");
		hit = canvas;
		row.remove();
		await Promise.resolve();
		expect(image.dataset.cursorSlot).toBe("default");
		moveFn(250, 270, host, "pointerleave");
		expect(image.hidden).toBe(false);
		moveFn(700, 900);
		expect(image.hidden).toBe(true);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(400, 420);
		expect(image.hidden).toBe(false);
		await Effect.runPromise(cursor.closeFx);
		expect(image.isConnected).toBe(false);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(500, 520);
		expect(image.hidden).toBe(true);
	} finally {
		await Effect.runPromise(cursor.closeFx);
		registry.dispose();
		window.removeEventListener("pointermove", stopGestureFn, true);
	}
});
