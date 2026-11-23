import type { PropsWithChildren } from "react";
import { motion } from "motion/react";

import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useOverlayFocus } from "~/primitive/ui/useOverlayFocus";

/** One paused-menu overlay (Settings, Load) covering the retained menu with a modal input boundary. */
export const GameMenuPanel = ({
	children,
	onCloseFn,
	dataUi,
	disabled,
	className,
	saveShortcuts,
}: PropsWithChildren<{
	readonly onCloseFn: () => void;
	readonly dataUi: string;
	/** A pending command: the backdrop waits instead of closing. */
	readonly disabled: boolean;
	/** Panel sizing beside the shared menu panel style. */
	readonly className: string;
	/** `pass` leaves F5/F9 to the Menu's quick save and quick load; `swallow` suppresses them. */
	readonly saveShortcuts: "pass" | "swallow";
}>) => {
	const focus = useOverlayFocus({
		onCloseFn,
	});
	return (
		<div
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDown={(event) => {
				if ((event.key === "F5" || event.key === "F9") && !hasModifierKeyFn(event)) {
					if (saveShortcuts === "pass") return;
					event.preventDefault();
				}
				focus.onKeyDownFn(event);
			}}
			className="absolute inset-0 z-10 flex items-center justify-end overflow-hidden p-[var(--ak-viewport-padding)] outline-none"
			{...readDataUiFn({
				dataUi,
				state: {
					cursor: disabled ? "wait" : "back",
				},
			})}
			onPointerDown={(event) => {
				if (disabled || event.target !== event.currentTarget) return;
				event.preventDefault();
				onCloseFn();
			}}
			data-ui-overlay-layer="modal"
			data-ui-portal-root=""
		>
			<motion.div
				className={`${MenuStyle.panel} max-h-full w-full overflow-hidden ${className}`}
				initial={{
					opacity: 0,
					x: 12,
					scale: 0.985,
				}}
				animate={{
					opacity: 1,
					x: 0,
					scale: 1,
				}}
				transition={{
					duration: 0.18,
				}}
			>
				{children}
			</motion.div>
		</div>
	);
};
