import { Effect, Exit, Scope } from "effect";

import { DefaultGameCursor } from "~/game-scene/constant/DefaultGameCursor";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

export namespace createGameCursorFx {
	export interface Props {
		readonly host: HTMLElement;
		readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	}
}

/** One screen-space cursor covers the playable shell, including Detail, menus and their portals. */
export const createGameCursorFx = Effect.fn("createGameCursorFx")(function* ({
	host,
	game,
}: createGameCursorFx.Props) {
	const scope = yield* Scope.make();
	const closeFx = Scope.close(scope, Exit.void).pipe(Effect.uninterruptible);
	return yield* Effect.gen(function* () {
		const cursor = game.config.cursors.default;
		const size = 48;
		const hotspotX = (size * (cursor?.hotspotX ?? DefaultGameCursor.hotspotX)) / 100;
		const hotspotY = (size * (cursor?.hotspotY ?? DefaultGameCursor.hotspotY)) / 100;
		const root = document.documentElement;
		const image = document.createElement("img");
		image.dataset.ui = "GameCursor";
		image.className =
			"pointer-events-none fixed left-0 top-0 z-[1000] size-12 select-none object-contain [view-transition-name:serakki-board-cursor]";
		image.draggable = false;
		image.hidden = true;
		let closed = false;
		let pointer: Pick<PointerEvent, "pointerType" | "clientX" | "clientY"> | null = null;
		const hideFn = () => {
			if (pointer !== null) {
				root.style.setProperty("--ak-board-cursor-visible", "0");
				root.removeAttribute("data-game-cursor");
			}
			pointer = null;
			image.hidden = true;
		};
		const moveFn = (event: Pick<PointerEvent, "pointerType" | "clientX" | "clientY">) => {
			if (closed) return;
			const bounds = host.getBoundingClientRect();
			if (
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
			const x = `${event.clientX - hotspotX}px`;
			const y = `${event.clientY - hotspotY}px`;
			image.style.transform = `translate3d(${x}, ${y}, 0)`;
			root.style.setProperty("--ak-board-cursor-x", x);
			root.style.setProperty("--ak-board-cursor-y", y);
			image.hidden = image.naturalWidth === 0;
			root.style.setProperty("--ak-board-cursor-visible", image.hidden ? "0" : "1");
			// A portal or native snapshot can be the hit target; the shell still owns this viewport.
			root.setAttribute("data-game-cursor", "");
		};
		const visibilityFn = () => {
			if (document.hidden) hideFn();
		};
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				closed = true;
				hideFn();
				window.removeEventListener("pointermove", moveFn, true);
				window.removeEventListener("pointerdown", moveFn, true);
				host.removeEventListener("pointerenter", moveFn);
				host.removeEventListener("pointerleave", moveFn);
				host.removeEventListener("pointercancel", hideFn);
				window.removeEventListener("blur", hideFn);
				document.removeEventListener("visibilitychange", visibilityFn);
				image.removeAttribute("src");
				image.remove();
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
		document.body.append(image);
		// Subscribe before image I/O, while the child Pixi application is still initializing.
		window.addEventListener("pointermove", moveFn, true);
		window.addEventListener("pointerdown", moveFn, true);
		host.addEventListener("pointerenter", moveFn);
		host.addEventListener("pointerleave", moveFn);
		host.addEventListener("pointercancel", hideFn);
		window.addEventListener("blur", hideFn);
		document.addEventListener("visibilitychange", visibilityFn);
		yield* useMediaUrlFx(
			cursor === undefined ? DefaultGameCursor.url : game.getResourceUrlFn(cursor.artwork),
			(url) =>
				Effect.callback<void, Error>((resumeFn) => {
					const loadedFn = () => resumeFn(Effect.void);
					const failedFn = () =>
						resumeFn(
							Effect.fail(new Error("The game cursor Artwork could not be loaded.")),
						);
					image.addEventListener("load", loadedFn);
					image.addEventListener("error", failedFn);
					image.src = url;
					return Effect.sync(() => {
						image.removeEventListener("load", loadedFn);
						image.removeEventListener("error", failedFn);
					});
				}),
		);
		if (pointer !== null) moveFn(pointer);
		return {
			closeFx,
		};
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
