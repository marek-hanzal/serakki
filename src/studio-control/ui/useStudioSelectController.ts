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
import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type RefObject,
} from "react";
import type { LucideIcon } from "lucide-react";
import { match } from "ts-pattern";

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
		readonly disabled?: boolean;
		readonly onChangeFn: (value: Value) => void;
		readonly options: ReadonlyArray<Option<Value>>;
		readonly value: Value;
	}

	export interface Output<Value extends string> {
		readonly open: boolean;
		readonly selectedOption: Option<Value> | undefined;
		readonly activeValue: Value | undefined;
		readonly floatingStyles: CSSProperties;
		readonly portalRoot: RefObject<HTMLElement | null>;
		readonly referenceRefFn: (node: HTMLElement | null) => void;
		readonly menuRefFn: (node: HTMLElement | null) => void;
		readonly getReferencePropsFn: UseInteractionsReturn["getReferenceProps"];
		readonly getFloatingPropsFn: UseInteractionsReturn["getFloatingProps"];
		readonly chooseFn: (value: Value) => void;
		readonly hoverOptionFn: (value: Value) => void;
		readonly keyDownFn: (event: KeyboardEvent<HTMLButtonElement>) => void;
		readonly blurFn: () => void;
	}
}

/** Owns the dropdown lifetime; the caller's value remains the only selection truth. */
export const useStudioSelectController = <Value extends string>({
	disabled = false,
	onChangeFn,
	options,
	value,
}: useStudioSelectController.Props<Value>): useStudioSelectController.Output<Value> => {
	const [open, setOpenFn] = useState(false);
	const [cursor, setCursorFn] = useState<Value>();
	const selectedOption = options.find((option) => option.value === value);
	const enabledOptions = options.filter((option) => !option.disabled);
	const activeOption =
		enabledOptions.find((option) => option.value === cursor) ??
		enabledOptions.find((option) => option.value === value) ??
		enabledOptions[0];
	const handleOpenChangeFn = useCallback((nextOpen: boolean) => {
		setOpenFn(nextOpen);
		if (!nextOpen) setCursorFn(undefined);
	}, []);
	useLayoutEffect(() => {
		if (disabled) handleOpenChangeFn(false);
	}, [
		disabled,
		handleOpenChangeFn,
	]);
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
		onOpenChange: handleOpenChangeFn,
		open,
		placement: "bottom-end",
		whileElementsMounted: autoUpdate,
	});
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			useClick(context, {
				keyboardHandlers: false,
			}),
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
		if (disabled || !open || !enabledOptions.some((option) => option.value === nextValue))
			return;
		const reference = refs.domReference.current;
		if (reference instanceof HTMLElement) reference.focus();
		onChangeFn(nextValue);
		handleOpenChangeFn(false);
	};
	// The trigger keeps focus; Tab closes the portal and follows the form's native order.
	const keyDownFn = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (disabled) return;
		match(event.key)
			.with("Tab", () => handleOpenChangeFn(false))
			.with("Escape", () => {
				if (!open) return;
				event.preventDefault();
				handleOpenChangeFn(false);
			})
			.with("ArrowDown", "ArrowUp", () => {
				event.preventDefault();
				const index = enabledOptions.findIndex((option) => option === activeOption);
				const offset = event.key === "ArrowDown" ? 1 : -1;
				const nextIndex = open
					? (index + offset + enabledOptions.length) % enabledOptions.length
					: Math.max(0, index);
				setCursorFn(enabledOptions[nextIndex]?.value);
				handleOpenChangeFn(true);
			})
			.with("Enter", " ", () => {
				event.preventDefault();
				if (!open) handleOpenChangeFn(true);
				else if (activeOption !== undefined) chooseFn(activeOption.value);
			})
			.otherwise(() => undefined);
	};
	return {
		open,
		selectedOption,
		activeValue: activeOption?.value,
		floatingStyles,
		portalRoot,
		referenceRefFn,
		menuRefFn: refs.setFloating,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
		hoverOptionFn: setCursorFn,
		keyDownFn,
		blurFn: () => handleOpenChangeFn(false),
	};
};
