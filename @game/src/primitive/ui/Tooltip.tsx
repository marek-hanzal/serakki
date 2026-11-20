import { FloatingPortal, useMergeRefs } from "@floating-ui/react";
import {
	cloneElement,
	type HTMLAttributes,
	type ReactElement,
	type ReactNode,
	type Ref,
} from "react";
import { twMerge } from "tailwind-merge";
import { useTooltipController } from "./useTooltipController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

interface TooltipProps extends useTooltipController.Props {
	readonly children: ReactElement<
		HTMLAttributes<Element> & {
			readonly ref?: Ref<Element>;
		}
	>;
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
		mounted,
		floatingStyles,
		referenceRefFn,
		tooltipRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
	} = useTooltipController({
		placement,
	});
	const mergedReferenceRefFn = useMergeRefs([
		referenceRefFn,
		children.props.ref,
	]);

	return (
		<>
			{cloneElement(
				children,
				getReferencePropsFn({
					...children.props,
					ref: mergedReferenceRefFn,
				}),
			)}
			{mounted ? (
				<FloatingPortal>
					<div
						ref={tooltipRefFn}
						{...readDataUiFn({
							dataUi: "Tooltip",
							state: {
								open,
							},
						})}
						style={floatingStyles}
						className={twMerge(
							"z-10 max-w-[min(40.5rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface-raised px-3 py-2 text-xs leading-5 break-words whitespace-normal text-foreground shadow-xl data-[ui-open=false]:pointer-events-none",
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
