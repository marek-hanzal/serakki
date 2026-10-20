import { forwardRef, type ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/ui/constant/CursorClassName";
import { LinkButtonClassName } from "~/ui/constant/LinkButtonClassName";
import type { CursorSemantic } from "~/ui/type/CursorSemantic";

type LinkButtonCursorIntent = Extract<
	CursorSemantic,
	"not-allowed" | "pointer" | "progress" | "wait"
>;

interface LinkButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	readonly cursorIntent?: LinkButtonCursorIntent;
}

/** Renders a native button with the canonical inline-link affordance. */
export const LinkButton = forwardRef<HTMLButtonElement, LinkButtonProps>(
	({ className, cursorIntent = "pointer", disabled, type = "button", ...props }, ref) => (
		<button
			ref={ref}
			type={type}
			disabled={disabled}
			className={twMerge(
				LinkButtonClassName,
				CursorClassName[
					disabled && cursorIntent !== "progress" && cursorIntent !== "wait"
						? "not-allowed"
						: cursorIntent
				],
				className,
			)}
			{...props}
		/>
	),
);
LinkButton.displayName = "LinkButton";
