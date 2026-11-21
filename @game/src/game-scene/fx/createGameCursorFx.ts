// long-file: 379 lines; one cursor overlay: slot priority readers, layered artwork, pointer and gesture listeners, image loading and finalizers share one anchor element, gesture slots and scope.
import { Effect, Exit, Scope } from "effect";
import { match } from "ts-pattern";

import { BoardPanEvent } from "~/game-scene/constant/BoardPanEvent";
import { BoardEdgePanEvent } from "~/game-scene/constant/BoardEdgePanEvent";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { ItemDropPendingEvent } from "~/tile-interaction/constant/ItemDropPendingEvent";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";

export namespace createGameCursorFx {
	export interface Props {
		readonly host: HTMLElement;
		readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	}
}

const readCursorSlotFn = (
	panning: boolean,
	drag: CursorSlotEnumSchema.Type | null,
	control: CursorSlotEnumSchema.Type | null,
	edge: CursorSlotEnumSchema.Type | null,
	hover: CursorSlotEnumSchema.Type | null,
): CursorSlotEnumSchema.Type => {
	if (panning) return "pan";
	return drag ?? control ?? edge ?? hover ?? "default";
};

const readDragSlotFn = (detail: unknown): CursorSlotEnumSchema.Type | null | undefined =>
	match(detail)
		.with("drag", "move", "ignored", () => "drag" as const)
		.with("interaction", () => "drag-apply-receive" as const)
		.with("swap", () => "drag-swap" as const)
		.with("reject", () => "blocked" as const)
		.with(null, () => null)
		.otherwise(() => undefined);

const readEdgeSlotFn = (detail: unknown): CursorSlotEnumSchema.Type | null | undefined =>
	match(detail)
		.with("left", () => "edge-left" as const)
		.with("right", () => "edge-right" as const)
		.with("up", () => "edge-up" as const)
		.with("down", () => "edge-down" as const)
		.with(null, () => null)
		.otherwise(() => undefined);

const readHoverSlotFn = (detail: unknown): CursorSlotEnumSchema.Type | null | undefined =>
	match(detail)
		.with("grab", "action", "wait", (slot) => slot)
		.with(null, () => null)
		.otherwise(() => undefined);

/** One screen-space anchor keeps every cursor hotspot under the pointer, including during crossfade. */
export const createGameCursorFx = Effect.fn("createGameCursorFx")(function* ({
	host,
	game,
}: createGameCursorFx.Props) {
	const scope = yield* Scope.make();
	const closeFx = Scope.close(scope, Exit.void).pipe(Effect.uninterruptible);
	return yield* Effect.gen(function* () {
		const registry = yield* AtomRegistry.AtomRegistry;
		const root = document.documentElement;
		const size = CursorSize.default;
		const artworkInset = size * 2;
		const inset = CursorSize.max * 2;
		// A rotating corner hotspot can sweep the image's diagonal, plus its blurred shadow.
		const anchor = document.createElement("div");
		anchor.dataset.ui = "GameCursor";
		anchor.className =
			"pointer-events-none fixed left-0 top-0 z-[1000] [view-transition-name:serakki-board-cursor]";
		anchor.style.width = `${inset * 2}px`;
		anchor.style.height = `${inset * 2}px`;
		anchor.hidden = true;
		// This base-size layer scales around the click point, preserving every authored hotspot.
		const artwork = document.createElement("div");
		artwork.dataset.ui = "GameCursorArtwork";
		artwork.className = "pointer-events-none absolute size-48";
		artwork.style.left = `${inset - artworkInset}px`;
		artwork.style.top = `${inset - artworkInset}px`;
		artwork.style.transformOrigin = `${artworkInset}px ${artworkInset}px`;
		const applySizeFn = (pixels: number) => {
			artwork.style.transform = `scale(${pixels / size})`;
		};
		applySizeFn(registry.get(CursorSizeAtom));
		anchor.append(artwork);
		const unsubscribeSizeFn = registry.subscribe(CursorSizeAtom, applySizeFn);
		yield* Effect.addFinalizer(() => Effect.sync(unsubscribeSizeFn));
		const cursors = CursorSlotEnumSchema.options.map((slot) => {
			const builtin = BuiltinGameCursors[slot];
			const cursor = game.config.cursors[slot];
			const hotspot = cursor ?? builtin;
			const image = document.createElement("img");
			const placement = slot === "wait" ? document.createElement("div") : image;
			image.dataset.ui = "GameCursorImage";
			image.dataset.cursorSlot = slot;
			image.className =
				"pointer-events-none absolute left-0 top-0 size-12 select-none object-contain transition-opacity duration-75 ease-linear";
			image.style.opacity = "0";
			placement.style.transform = `translate3d(${artworkInset - (size * hotspot.hotspotX) / 100}px, ${artworkInset - (size * hotspot.hotspotY) / 100}px, 0)`;
			if (placement !== image) {
				placement.className =
					"pointer-events-none absolute left-0 top-0 size-12 drop-shadow-cursor";
				image.style.transformOrigin = `${hotspot.hotspotX}% ${hotspot.hotspotY}%`;
				placement.append(image);
			} else image.classList.add("drop-shadow-cursor");
			image.draggable = false;
			artwork.append(placement);
			return {
				slot,
				image,
				source: cursor === undefined ? builtin.url : game.getResourceUrlFn(cursor.artwork),
			};
		});
		let closed = false;
		let panCanvas: HTMLCanvasElement | null = null;
		let pendingDropCanvas: HTMLCanvasElement | null = null;
		let drag: {
			readonly canvas: HTMLCanvasElement;
			readonly slot: CursorSlotEnumSchema.Type;
		} | null = null;
		let edge: {
			readonly canvas: HTMLCanvasElement;
			readonly slot: CursorSlotEnumSchema.Type;
		} | null = null;
		let hover: {
			readonly canvas: HTMLCanvasElement;
			readonly slot: CursorSlotEnumSchema.Type;
		} | null = null;
		let pointer: Pick<PointerEvent, "pointerType" | "clientX" | "clientY"> | null = null;
		const readControlCursorFn = (): CursorSlotEnumSchema.Type | null => {
			if (pointer === null) return null;
			const target = document.elementFromPoint(pointer.clientX, pointer.clientY);
			if (target === null || !host.contains(target)) return "default";
			if (target.closest("[inert]")) return "blocked";
			// Only the backdrop itself closes; its descendants retain their own interaction.
			if (target.getAttribute("data-ui-cursor") === "back") return "back";
			if (target.closest('[data-ui-cursor-scope="wait"]')) return "wait";
			// biome-ignore lint/plugin/review-if-heavy-block: Cursor admission has ordered overrides. The pending drop wait applies to the exact canvas before generic control discovery.
			if (target instanceof HTMLCanvasElement && pendingDropCanvas === target) return "wait";
			const control = target.closest("button, a[href], [data-ui-cursor]");
			if (control === null || !host.contains(control))
				return target instanceof HTMLCanvasElement ? null : "default";
			if (control.closest("[inert]")) return "blocked";
			const intent = control.getAttribute("data-ui-cursor");
			if (intent === "wait" || intent === "progress") return "wait";
			if (control.matches(":disabled, [data-ui-disabled=true]")) return "blocked";
			return match(intent)
				.with("not-allowed", () => "blocked" as const)
				.with("pointer", null, () => "action" as const)
				.otherwise(() => "default");
		};
		const paintFn = () => {
			if (pointer === null || closed) return;
			const slot = readCursorSlotFn(
				panCanvas !== null && host.contains(panCanvas),
				drag !== null && host.contains(drag.canvas) ? drag.slot : null,
				readControlCursorFn(),
				edge !== null && host.contains(edge.canvas) ? edge.slot : null,
				hover !== null && host.contains(hover.canvas) ? hover.slot : null,
			);
			const selected =
				cursors.find((cursor) => cursor.slot === slot && cursor.image.naturalWidth > 0) ??
				cursors[0];
			if (selected === undefined) return;
			if (anchor.dataset.cursorSlot !== selected.slot) {
				anchor.dataset.cursorSlot = selected.slot;
				for (const cursor of cursors)
					cursor.image.style.opacity = cursor === selected ? "1" : "0";
			}
			const x = `${pointer.clientX - inset}px`;
			const y = `${pointer.clientY - inset}px`;
			anchor.style.transform = `translate3d(${x}, ${y}, 0)`;
			root.style.setProperty("--ak-board-cursor-x", x);
			root.style.setProperty("--ak-board-cursor-y", y);
			anchor.hidden =
				selected.image.naturalWidth === 0 ||
				host.querySelector('[data-ui-board-transition="true"]') !== null;
			root.style.setProperty("--ak-board-cursor-visible", anchor.hidden ? "0" : "1");
			root.setAttribute("data-game-cursor", "");
		};
		const hideFn = () => {
			if (pointer !== null) {
				root.style.setProperty("--ak-board-cursor-visible", "0");
				root.removeAttribute("data-game-cursor");
			}
			pointer = null;
			anchor.hidden = true;
		};
		const moveFn = (event: Pick<PointerEvent, "pointerType" | "clientX" | "clientY">) => {
			if (closed) return;
			const bounds = host.getBoundingClientRect();
			if (
				// biome-ignore lint/plugin/review-long-condition: The custom cursor follows only a mouse inside the host’s half-open client rectangle.
				event.pointerType !== "mouse" ||
				event.clientX < bounds.left ||
				event.clientX >= bounds.right ||
				event.clientY < bounds.top ||
				event.clientY >= bounds.bottom
			) {
				hideFn();
				return;
			}
			pointer = {
				pointerType: event.pointerType,
				clientX: event.clientX,
				clientY: event.clientY,
			};
			paintFn();
		};
		const gestureFn = (event: Event) => {
			if (!(event instanceof CustomEvent) || !(event.target instanceof HTMLCanvasElement))
				return;
			const canvas = event.target;
			const detail: unknown = event.detail;
			match(event.type)
				.with(ItemDropPendingEvent, () => {
					if (typeof detail !== "boolean" || (!detail && pendingDropCanvas !== canvas))
						return;
					pendingDropCanvas = detail ? canvas : null;
				})
				.with(BoardPanEvent, () => {
					if (typeof detail !== "boolean" || (!detail && panCanvas !== canvas)) return;
					panCanvas = detail ? canvas : null;
				})
				.with(ItemDragEvent, () => {
					const slot = readDragSlotFn(detail);
					if (slot === undefined || (slot === null && drag?.canvas !== canvas)) return;
					drag =
						slot === null
							? null
							: {
									canvas,
									slot,
								};
				})
				.with(BoardEdgePanEvent, () => {
					const slot = readEdgeSlotFn(detail);
					if (slot === undefined || (slot === null && edge?.canvas !== canvas)) return;
					edge =
						slot === null
							? null
							: {
									canvas,
									slot,
								};
				})
				.with(ItemHoverEvent, () => {
					const slot = readHoverSlotFn(detail);
					if (slot === undefined || (slot === null && hover?.canvas !== canvas)) return;
					hover =
						slot === null
							? null
							: {
									canvas,
									slot,
								};
				})
				.otherwise(() => {});
			paintFn();
		};
		const visibilityFn = () => {
			if (document.hidden) hideFn();
		};
		// React retains control admission. Observe its DOM projection for a stationary pointer.
		const controls = new MutationObserver(paintFn);
		controls.observe(host, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: [
				"disabled",
				"data-ui-disabled",
				"data-ui-cursor",
				"data-ui-cursor-scope",
				"data-ui-board-transition",
				"inert",
				"href",
				"hidden",
				"style",
				"class",
			],
		});
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				closed = true;
				controls.disconnect();
				hideFn();
				window.removeEventListener("pointermove", moveFn, true);
				window.removeEventListener("pointerdown", moveFn, true);
				window.removeEventListener("pointerup", moveFn, true);
				host.removeEventListener("pointerenter", moveFn);
				host.removeEventListener("pointerleave", moveFn);
				host.removeEventListener("pointercancel", hideFn);
				host.removeEventListener("scroll", paintFn, true);
				host.removeEventListener(BoardPanEvent, gestureFn);
				host.removeEventListener(ItemDragEvent, gestureFn);
				host.removeEventListener(BoardEdgePanEvent, gestureFn);
				host.removeEventListener(ItemHoverEvent, gestureFn);
				host.removeEventListener(ItemDropPendingEvent, gestureFn);
				window.removeEventListener("blur", hideFn);
				document.removeEventListener("visibilitychange", visibilityFn);
				for (const { image } of cursors) image.removeAttribute("src");
				anchor.remove();
				if (document.querySelector('[data-ui="GameCursor"]') === null) {
					root.removeAttribute("data-game-cursor");
					for (const key of [
						"--ak-board-cursor-x",
						"--ak-board-cursor-y",
						"--ak-board-cursor-visible",
					])
						root.style.removeProperty(key);
				}
			}),
		);
		document.body.append(anchor);
		// Subscribe before image I/O and before the child camera's capture listeners.
		window.addEventListener("pointermove", moveFn, true);
		window.addEventListener("pointerdown", moveFn, true);
		window.addEventListener("pointerup", moveFn, true);
		host.addEventListener("pointerenter", moveFn);
		host.addEventListener("pointerleave", moveFn);
		host.addEventListener("pointercancel", hideFn);
		host.addEventListener("scroll", paintFn, true);
		host.addEventListener(BoardPanEvent, gestureFn);
		host.addEventListener(ItemDragEvent, gestureFn);
		host.addEventListener(BoardEdgePanEvent, gestureFn);
		host.addEventListener(ItemHoverEvent, gestureFn);
		host.addEventListener(ItemDropPendingEvent, gestureFn);
		window.addEventListener("blur", hideFn);
		document.addEventListener("visibilitychange", visibilityFn);
		yield* Effect.forEach(
			cursors,
			({ image, source }) =>
				useMediaUrlFx(source, (url) =>
					Effect.callback<void, Error>((resumeFn) => {
						const cleanupFn = () => {
							image.removeEventListener("load", loadedFn);
							image.removeEventListener("error", failedFn);
						};
						const loadedFn = () => {
							cleanupFn();
							paintFn();
							resumeFn(Effect.void);
						};
						const failedFn = () => {
							cleanupFn();
							resumeFn(
								Effect.fail(
									new Error("The game cursor Artwork could not be loaded."),
								),
							);
						};
						image.addEventListener("load", loadedFn);
						image.addEventListener("error", failedFn);
						image.src = url;
						return Effect.sync(cleanupFn);
					}),
				),
			{
				concurrency: "unbounded",
				discard: true,
			},
		);
		paintFn();
		return {
			closeFx,
		};
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
