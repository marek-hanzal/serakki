import type { PropsWithChildren } from "react";
import { motion } from "motion/react";

import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useOverlayFocus } from "~/primitive/ui/useOverlayFocus";

/** Settings and Cheats cover the retained menu with the same modal input boundary. */
export const GameMenuPanel = ({
	children,
	onCloseFn,
	dataUi,
	disabled,
}: PropsWithChildren<{
	readonly onCloseFn: () => void;
	readonly dataUi: string;
	readonly disabled: boolean;
}>) => {
	const focus = useOverlayFocus({
		onCloseFn,
	});
	return (
		<div
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDown={(event) => {
				if ((event.key === "F5" || event.key === "F9") && !hasModifierKeyFn(event))
					event.preventDefault();
				focus.onKeyDownFn(event);
			}}
			className="absolute inset-0 z-10 flex items-center justify-end overflow-hidden p-[var(--ak-viewport-padding)] outline-none"
			{...readDataUiFn({
				dataUi,
				state: {
					cursor: disabled ? "default" : "back",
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
				className={`${MenuStyle.panel} h-[min(36rem,100%)] max-h-full w-full max-w-lg overflow-hidden`}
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
