import { forwardRef, type TextareaHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";

interface StudioTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "rows"> {
	readonly minRows?: number;
	readonly maxRows?: number | null;
}

/** Renders one native textarea that grows with content between explicit row boundaries. */
export const StudioTextarea = forwardRef<HTMLTextAreaElement, StudioTextareaProps>(
	({ className, maxRows = 12, minRows = 6, style, ...props }, ref) => {
		const minimum = Math.max(1, Math.floor(minRows));
		const maximum =
			maxRows === null ? null : Math.max(minimum, Math.max(1, Math.floor(maxRows)));
		return (
			<textarea
				ref={ref}
				className={twMerge(
					StudioInputClassName,
					"resize-none overflow-y-auto leading-6",
					className,
				)}
				rows={minimum}
				style={{
					...style,
					fieldSizing: "content",
					minHeight: `calc(${minimum}lh + 1rem + 2px)`,
					maxHeight: maximum === null ? undefined : `calc(${maximum}lh + 1rem + 2px)`,
				}}
				{...props}
			/>
		);
	},
);

StudioTextarea.displayName = "StudioTextarea";
