import { forwardRef, type ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly "data-ui"?: string;
	readonly cursorIntent?: readControlCursorSemanticFn.Intent;
};

export const createButtonFn = (displayName: string, variant: keyof typeof ButtonStyle.variants) => {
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
					className={twMerge(
						ButtonStyle.base,
						ButtonStyle.variants[variant],
						CursorClassName[cursor],
						className,
					)}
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
