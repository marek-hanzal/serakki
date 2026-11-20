import { ModalStyle } from "~/primitive/constant/ModalStyle";
import type { PropsWithChildren } from "react";
import { createPortal } from "react-dom";

import { useOverlayFocus } from "~/primitive/ui/useOverlayFocus";

/** Owns modal focus and keyboard isolation while the caller owns its dialog and commands. */
export const Overlay = ({
	children,
	onCloseFn,
	layer = "modal",
}: PropsWithChildren<{
	readonly onCloseFn: () => void;
	readonly layer?: "modal" | "confirmation";
}>) => {
	const focus = useOverlayFocus({
		onCloseFn,
	});
	// Dialog paint must escape masked content scrollports while React event ownership stays intact.
	return typeof document === "undefined"
		? null
		: createPortal(
				<div
					className={`fixed inset-0 z-[100] data-[ui-overlay-layer=confirmation]:z-[110] grid place-items-center ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)]`}
					data-ui="Overlay"
					data-ui-overlay-layer={layer}
					tabIndex={-1}
					ref={focus.overlayRef}
					onKeyDown={focus.onKeyDownFn}
				>
					{children}
				</div>,
				document.body,
			);
};
