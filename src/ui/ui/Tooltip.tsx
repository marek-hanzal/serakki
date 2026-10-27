import { FloatingPortal } from "@floating-ui/react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { useTooltipController } from "./useTooltipController";

interface TooltipProps extends useTooltipController.Props {
	readonly children: ReactElement;
	readonly content: ReactNode;
	readonly contentClassName?: string;
	readonly disabled?: boolean;
}

const ActiveTooltip = ({
	children,
	content,
	contentClassName,
	placement,
}: Omit<TooltipProps, "disabled">) => {
	const {
		open,
		floatingStyles,
		referenceRefFn,
		tooltipRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
	} = useTooltipController({
		placement,
	});

	return (
		<>
			{cloneElement(
				children,
				getReferencePropsFn({
					ref: referenceRefFn,
				}),
			)}
			{open ? (
				<FloatingPortal>
					<div
						ref={tooltipRefFn}
						data-ui="Tooltip"
						style={floatingStyles}
						className={twMerge(
							"z-10 max-w-[min(40.5rem,calc(100vw-1rem))] rounded-lg border border-line bg-surface-raised px-3 py-2 text-xs leading-5 break-words whitespace-normal text-foreground shadow-xl",
							contentClassName,
						)}
						{...getFloatingPropsFn()}
					>
						{content}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};

/** Disabled help renders only its child and acquires no hover or portal resources. */
export const Tooltip = ({ disabled = false, ...props }: TooltipProps) =>
	disabled ? props.children : <ActiveTooltip {...props} />;
