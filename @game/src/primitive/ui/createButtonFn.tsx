import { forwardRef, type ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly "data-ui"?: string;
	readonly cursorIntent?: readControlCursorSemanticFn.Intent;
};

/** Native button with one control paint; callers own the class string, cursor and `data-ui` stay shared. */
export const createButtonFn = (displayName: string, paintClassName: string) => {
	const Component = forwardRef<HTMLButtonElement, ButtonProps>(
		({ className, cursorIntent, disabled, type = "button", ...props }, ref) => {
			const cursor = readControlCursorSemanticFn({
				disabled,
				intent: cursorIntent,
			});
			return (
				<button
					ref={ref}
					type={type}
					disabled={disabled}
					className={twMerge(paintClassName, CursorClassName[cursor], className)}
					{...props}
					{...readDataUiFn({
						dataUi: props["data-ui"] ?? displayName,
						state: {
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
