import { forwardRef, type ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { LinkButtonClassName } from "~/primitive/constant/LinkButtonClassName";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

interface LinkButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	readonly "data-ui"?: string;
	readonly cursorIntent?: readControlCursorSemanticFn.Intent;
}

/** Renders a native button with the canonical inline-link affordance. */
export const LinkButton = forwardRef<HTMLButtonElement, LinkButtonProps>(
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
				className={twMerge(LinkButtonClassName, CursorClassName[cursor], className)}
				{...props}
				{...readDataUiFn({
					dataUi: props["data-ui"] ?? "LinkButton",
					state: {
						cursor,
					},
				})}
			/>
		);
	},
);
LinkButton.displayName = "LinkButton";
