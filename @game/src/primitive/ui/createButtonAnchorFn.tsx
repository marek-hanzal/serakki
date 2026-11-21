import type { ButtonAnchor } from "~/primitive/type/ButtonAnchor";
import { forwardRef, type MouseEventHandler } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Routed anchor with one control paint; a disabled link keeps its focus but rejects activation. */
export const createButtonAnchorFn = (displayName: string, paintClassName: string): ButtonAnchor => {
	const Component = forwardRef<HTMLAnchorElement, ButtonAnchor.Props>(
		({ className, cursorIntent, linkDisabled = false, onClick: onClickFn, ...props }, ref) => {
			const cursor = readControlCursorSemanticFn({
				disabled: linkDisabled,
				intent: cursorIntent,
			});
			const handleClickFn: MouseEventHandler<HTMLAnchorElement> = (event) => {
				if (linkDisabled) {
					event.preventDefault();
					return;
				}
				onClickFn?.(event);
			};
			return (
				<a
					{...props}
					ref={ref}
					className={twMerge(paintClassName, CursorClassName[cursor], className)}
					onClick={handleClickFn}
					{...readDataUiFn({
						dataUi: props["data-ui"] ?? displayName,
						state: {
							disabled: linkDisabled,
							cursor,
						},
					})}
				/>
			);
		},
	);
	Component.displayName = displayName;
	return Component;
};
