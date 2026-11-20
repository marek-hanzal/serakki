import { Effect } from "effect";

// DOM presence, paint order and the explicit confirmation layer own the current input surface.
export const readTopOverlayFx = (document: Document, retiring?: HTMLElement) =>
	Effect.sync(() => {
		const overlays = Array.from(
			document.querySelectorAll<HTMLElement>("[data-ui-overlay-layer]"),
		).filter(
			(overlay) =>
				overlay !== retiring &&
				!retiring?.contains(overlay) &&
				overlay.closest("[hidden], [inert]") === null,
		);
		return (
			overlays.findLast((overlay) => overlay.dataset.uiOverlayLayer === "confirmation") ??
			overlays.at(-1)
		);
	});
