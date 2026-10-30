import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useClick,
	useDismiss,
	useFloating,
	useInteractions,
	type UseInteractionsReturn,
} from "@floating-ui/react";
import { useCallback, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { LucideIcon } from "lucide-react";

export namespace useStudioSelectController {
	export interface Option<Value extends string> {
		readonly disabled?: boolean;
		readonly description?: string;
		readonly icon?: LucideIcon;
		readonly label: string;
		readonly trailingLabel?: string;
		readonly value: Value;
	}

	export interface Props<Value extends string> {
		readonly onChangeFn: (value: Value) => void;
		readonly options: ReadonlyArray<Option<Value>>;
		readonly value: Value;
	}

	export interface Output<Value extends string> {
		readonly open: boolean;
		readonly selectedOption: Option<Value> | undefined;
		readonly floatingStyles: CSSProperties;
		readonly portalRoot: RefObject<HTMLElement | null>;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly chooseFn: (value: Value) => void;
	}
}

/** Owns the dropdown lifetime; the caller's value remains the only selection truth. */
export const useStudioSelectController = <Value extends string>({
	onChangeFn,
	options,
	value,
}: useStudioSelectController.Props<Value>): useStudioSelectController.Output<Value> => {
	const [open, setOpenFn] = useState(false);
	const selectedOption = options.find((option) => option.value === value);
	const { context, floatingStyles, refs } = useFloating({
		middleware: [
			offset(4),
			flip(),
			shift({
				padding: 8,
			}),
			size({
				padding: 8,
				apply: ({ elements, rects }) => {
					elements.floating.style.width = `${rects.reference.width}px`;
				},
			}),
		],
		onOpenChange: setOpenFn,
		open,
		placement: "bottom-end",
		whileElementsMounted: autoUpdate,
	});
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			useClick(context),
			useDismiss(context),
		]);
	const portalRoot = useRef<HTMLElement | null>(null);
	const referenceRefFn = useCallback(
		(node: HTMLElement | null) => {
			portalRoot.current = node?.closest<HTMLElement>("[data-ui-portal-root]") ?? null;
			refs.setReference(node);
		},
		[
			refs.setReference,
		],
	);
	const chooseFn = (nextValue: Value) => {
		onChangeFn(nextValue);
		setOpenFn(false);
	};
	return {
		open,
		selectedOption,
		floatingStyles,
		portalRoot,
		referenceRefFn,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
	};
};
