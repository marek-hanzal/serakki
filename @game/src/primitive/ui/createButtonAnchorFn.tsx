import type { ButtonAnchor } from "~/primitive/type/ButtonAnchor";
import { forwardRef, type MouseEventHandler } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

export const createButtonAnchorFn = (
	displayName: string,
	variant: keyof typeof ButtonStyle.variants,
): ButtonAnchor => {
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
					className={twMerge(
						ButtonStyle.base,
						ButtonStyle.variants[variant],
						CursorClassName[cursor],
						className,
					)}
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
