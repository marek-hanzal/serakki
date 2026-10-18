import { match } from "ts-pattern";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Search } from "lucide-react";

import {
	autoUpdate,
	flip,
	FloatingPortal,
	offset,
	shift,
	size,
	useDismiss,
	useFloating,
	useInteractions,
} from "@floating-ui/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { useDebouncedSearchQuery } from "~/ui/ui/useDebouncedSearchQuery";
import { useFuseSearch } from "~/ui/ui/useFuseSearch";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { SearchInput } from "~/ui/ui/SearchInput";
import { editorDisabledInputClassName } from "~/editor-control/constant/EditorInputClassName";

export interface EditorSearchOption {
	readonly id: string;
	readonly label: string;
	readonly meta?: string;
	readonly terms: readonly string[];
	readonly identityTerms?: readonly string[];
	readonly descriptionTerms?: readonly string[];
	readonly keywordTerms?: readonly string[];
	readonly relatedTerms?: readonly string[];
}

interface EditorSearchComboboxProps {
	readonly density?: "default" | "compact";
	readonly disabled?: boolean;
	readonly displaySelectedLabel?: boolean;
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly description?: ReactNode;
	readonly emptyLabel: string;
	readonly error?: string;
	readonly options: readonly EditorSearchOption[];
	readonly searchFn?: (query: string) => readonly string[];
	readonly placeholder?: string;
	readonly required?: boolean;
	readonly value: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (value: string) => void;
	readonly onInputChangeFn?: (value: string) => void;
	readonly optionContentLayout?: "inline" | "stacked";
	readonly renderOptionContentFn?: (option: EditorSearchOption) => ReactNode;
	readonly renderPreviewFn: (option: EditorSearchOption) => ReactNode;
	readonly renderSelectedPreviewFn?: (option: EditorSearchOption | undefined) => ReactNode;
}

/** One Fuse-backed picker shared by Item and Resource form fields. */
export const EditorSearchCombobox = ({
	density = "default",
	description,
	disabled = false,
	displaySelectedLabel = false,
	emptyLabel,
	error,
	label,
	labelVisible = true,
	onBlurFn,
	onChangeFn,
	onInputChangeFn,
	optionContentLayout = "stacked",
	options,
	placeholder,
	required = false,
	renderOptionContentFn,
	renderPreviewFn,
	renderSelectedPreviewFn,
	searchFn,
	value,
}: EditorSearchComboboxProps) => {
	const selectedOption = options.find((option) => option.id === value);
	const selectedPreview = renderSelectedPreviewFn?.(selectedOption);
	const selectedLabel = displaySelectedLabel ? (selectedOption?.label ?? value) : value;
	const translator = useTranslator();
	// Undefined is closed; only an open search owns a draft, including the empty query.
	const [search, setSearchFn] = useState<string>();
	const open = search !== undefined && !disabled;
	const query = search === undefined || disabled ? selectedLabel : search;
	const [cursor, setCursorFn] = useState<{
		readonly results: object;
		readonly index: number;
	}>();
	const keyboardScrollPendingRef = useRef(false);
	const committedChooseRef = useRef<((option: EditorSearchOption) => void) | undefined>(
		undefined,
	);
	const handleOpenChangeFn = useCallback(
		(nextOpen: boolean) => {
			if (nextOpen) {
				if (!disabled) setSearchFn((current) => current ?? "");
			} else {
				committedChooseRef.current = undefined;
				keyboardScrollPendingRef.current = false;
				setSearchFn(undefined);
				setCursorFn(undefined);
			}
		},
		[
			disabled,
		],
	);
	useLayoutEffect(() => {
		if (disabled) handleOpenChangeFn(false);
	}, [
		disabled,
		handleOpenChangeFn,
	]);
	const { context, elements, floatingStyles, refs } = useFloating({
		open,
		onOpenChange: handleOpenChangeFn,
		placement: "bottom-start",
		middleware: [
			offset(4),
			flip(),
			shift({
				padding: 8,
			}),
			size({
				padding: 8,
				apply: ({ availableHeight, elements, rects }) => {
					elements.floating.style.width = `${rects.reference.width}px`;
					elements.floating.style.maxHeight = `${Math.min(560, availableHeight)}px`;
				},
			}),
		],
		whileElementsMounted: autoUpdate,
	});
	const dismiss = useDismiss(context);
	const { getFloatingProps: getFloatingPropsFn, getReferenceProps: getReferencePropsFn } =
		useInteractions([
			dismiss,
		]);
	const candidates = useMemo(
		() =>
			searchFn === undefined
				? options.map(
						({
							id,
							terms,
							identityTerms,
							descriptionTerms,
							keywordTerms,
							relatedTerms,
						}) => ({
							identity: id,
							terms,
							identityTerms,
							descriptionTerms,
							keywordTerms,
							relatedTerms,
						}),
					)
				: [],
		[
			options,
			searchFn,
		],
	);
	const searchQuery = useDebouncedSearchQuery(open ? query : "");
	const searchPending = open && query !== searchQuery;
	const matchingIds = useFuseSearch(candidates, searchQuery, searchFn);
	const optionsById = useMemo(
		() =>
			new Map(
				options.map((option) => [
					option.id,
					option,
				]),
			),
		[
			options,
		],
	);
	const matches = useMemo(
		() =>
			matchingIds.flatMap((id) => {
				const option = optionsById.get(id);
				return option === undefined
					? []
					: [
							option,
						];
			}),
		[
			matchingIds,
			optionsById,
		],
	);
	const resultKey = useMemo(
		() =>
			JSON.stringify([
				searchQuery,
				matches.map(({ id }) => id),
			]),
		[
			searchQuery,
			matches,
		],
	);
	// Revisiting an earlier query/result order starts a new cursor lifetime too.
	const results = useMemo(
		() => ({}),
		[
			resultKey,
		],
	);
	const activeIndex = cursor?.results === results ? cursor.index : 0;
	// Small result sets retain natural flow; large catalogs mount only the menu viewport.
	const virtualized = matches.length > 20;
	const getScrollElementFn = useCallback(
		() => elements.floating,
		[
			elements.floating,
		],
	);
	const getOptionKeyFn = useCallback(
		(index: number) => matches[index]?.id ?? index,
		[
			matches,
		],
	);
	const virtualizer = useVirtualizer({
		count: matches.length,
		enabled: open && virtualized,
		getScrollElement: getScrollElementFn,
		getItemKey: getOptionKeyFn,
		estimateSize: () => 112,
		gap: 4,
		paddingStart: 6,
		paddingEnd: 6,
		overscan: 3,
	});
	const virtualOptions = virtualizer.getVirtualItems();
	useLayoutEffect(() => {
		if (open && virtualized) virtualizer.scrollToOffset(0);
	}, [
		results,
		open,
		virtualized,
		virtualizer,
	]);
	useLayoutEffect(() => {
		const menu = elements.floating;
		if (!open || menu === null || !keyboardScrollPendingRef.current) return;
		if (virtualized) {
			keyboardScrollPendingRef.current = false;
			virtualizer.scrollToIndex(activeIndex, {
				align: "auto",
			});
			return;
		}
		const activeOption = menu.querySelector<HTMLElement>(
			'[data-ui="EditorSearchComboboxOption"][data-ui-active="true"]',
		);
		if (activeOption === null) return;
		keyboardScrollPendingRef.current = false;
		// Keep keyboard navigation inside the menu; scrollIntoView also moves outer scrollers.
		const viewportTop = menu.getBoundingClientRect().top + menu.clientTop;
		const viewportBottom = viewportTop + menu.clientHeight;
		const optionBounds = activeOption.getBoundingClientRect();
		if (optionBounds.top < viewportTop) {
			menu.scrollTop -= viewportTop - optionBounds.top;
		} else if (optionBounds.bottom > viewportBottom) {
			menu.scrollTop += optionBounds.bottom - viewportBottom;
		}
	}, [
		activeIndex,
		elements.floating,
		open,
		virtualized,
		virtualizer,
	]);

	const chooseFn = useCallback(
		(option: EditorSearchOption): void => {
			if (committedChooseRef.current !== chooseFn) return;
			if (disabled || !open || searchPending || !matches.includes(option)) return;
			handleOpenChangeFn(false);
			onChangeFn(option.id);
		},
		[
			disabled,
			open,
			matches,
			handleOpenChangeFn,
			onChangeFn,
			searchPending,
		],
	);
	useLayoutEffect(() => {
		// Only the exact committed menu may choose; close and unmount retire this capability.
		committedChooseRef.current = chooseFn;
		return () => {
			committedChooseRef.current = undefined;
		};
	}, [
		chooseFn,
	]);
	const beginSearchFn = () => handleOpenChangeFn(true);
	const updateQueryFn = (nextQuery: string) => {
		if (disabled) return;
		keyboardScrollPendingRef.current = false;
		setSearchFn(nextQuery);
		onInputChangeFn?.(nextQuery);
	};

	const resultOptions = useMemo(
		() =>
			open
				? (virtualized
						? virtualOptions
						: matches.map((_, index) => ({
								index,
							}))
					).map((row) => {
						const index = row.index;
						const option = matches[index];
						if (option === undefined) return null;
						return (
							<button
								data-action={`select ${option.label.toLowerCase()}`}
								key={option.id}
								ref={virtualized ? virtualizer.measureElement : undefined}
								data-index={index}
								style={
									"start" in row
										? {
												transform: `translateY(${row.start}px)`,
											}
										: undefined
								}
								type="button"
								disabled={searchPending}
								className="flex w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-lg px-2.5 py-2 text-left data-[ui-selected=false]:enabled:hover:bg-surface-raised data-[ui-selected=false]:data-[ui-active=true]:enabled:bg-surface-raised data-[ui-selected=true]:bg-selection data-[ui-selected=true]:enabled:hover:bg-selection-hover data-[ui-selected=true]:data-[ui-active=true]:enabled:bg-selection-hover data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-1.5 data-[ui-virtual=true]:w-[calc(100%-0.75rem)]"
								onMouseDown={(event) => event.preventDefault()}
								onMouseEnter={() => {
									keyboardScrollPendingRef.current = false;
									setCursorFn({
										results,
										index,
									});
								}}
								onClick={() => chooseFn(option)}
								{...readDataUiFn({
									dataUi: "EditorSearchComboboxOption",
									state: {
										active: index === activeIndex,
										virtual: virtualized,
										selected: option.id === value,
									},
								})}
							>
								{renderPreviewFn(option)}
								{renderOptionContentFn === undefined ? (
									<span
										className="min-w-0 flex-1 data-[ui-layout=inline]:flex data-[ui-layout=inline]:items-center data-[ui-layout=inline]:gap-1.5"
										data-ui-layout={optionContentLayout}
									>
										<span
											className="block truncate text-sm font-semibold text-foreground data-[ui-layout=inline]:shrink-0"
											data-ui-layout={optionContentLayout}
										>
											{option.label}
										</span>
										{option.meta === undefined ? null : (
											<>
												<span
													className="hidden shrink-0 text-subtle data-[ui-layout=inline]:inline"
													data-ui-layout={optionContentLayout}
												>
													·
												</span>
												<span
													className="mt-0.5 block truncate text-xs text-subtle data-[ui-layout=inline]:mt-0 data-[ui-layout=inline]:min-w-0 data-[ui-layout=inline]:flex-1 data-[ui-layout=inline]:text-sm"
													data-ui-layout={optionContentLayout}
												>
													{option.meta}
												</span>
											</>
										)}
									</span>
								) : (
									renderOptionContentFn(option)
								)}
							</button>
						);
					})
				: null,
		[
			open,
			matches,
			activeIndex,
			value,
			chooseFn,
			searchPending,
			renderPreviewFn,
			renderOptionContentFn,
			optionContentLayout,
			virtualized,
			virtualOptions,
			virtualizer,
			results,
		],
	);

	return (
		<EditorValueField
			description={description}
			label={label}
			labelVisible={labelVisible}
			required={required}
			error={error}
		>
			<span className="flex min-w-0 items-center gap-2">
				{selectedPreview === undefined || selectedPreview === null ? null : (
					<span
						className="relative shrink-0 origin-center rounded-lg transition-[scale,box-shadow,background-color] duration-200 ease-out data-[ui-zoomable=true]:hover:z-40 data-[ui-zoomable=true]:hover:scale-[2.5] data-[ui-zoomable=true]:hover:bg-surface data-[ui-zoomable=true]:hover:shadow-xl"
						{...readDataUiFn({
							dataUi: "EditorSearchSelectedPreview",
							state: {
								zoomable: selectedOption !== undefined,
							},
						})}
					>
						{selectedPreview}
					</span>
				)}
				<span
					ref={refs.setReference}
					className="relative min-w-0 flex-1"
					{...getReferencePropsFn()}
				>
					<Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-subtle" />
					<SearchInput
						value={query}
						autoComplete="off"
						disabled={disabled}
						className={`min-h-[var(--ak-control-min-height)] w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] py-2 pl-9 text-sm text-foreground outline-none transition-colors placeholder:text-subtle data-[ui-invalid=true]:border-control-invalid data-[ui-density=compact]:h-9 data-[ui-density=compact]:min-h-9 data-[ui-density=compact]:py-1 ${editorDisabledInputClassName}`}
						placeholder={
							placeholder ??
							`${translator.textFn("Search")} ${label.toLocaleLowerCase()}…`
						}
						onBlur={() => {
							handleOpenChangeFn(false);
							onBlurFn?.();
						}}
						onValueChangeFn={updateQueryFn}
						onClick={beginSearchFn}
						onFocus={beginSearchFn}
						onKeyDown={(event) => {
							if (disabled) return;
							match(event.key)
								.with("Escape", () => {
									// Native search clearing would emit another input and reopen the draft.
									event.preventDefault();
									handleOpenChangeFn(false);
								})
								.with("ArrowDown", "ArrowUp", () => {
									event.preventDefault();
									keyboardScrollPendingRef.current = true;
									handleOpenChangeFn(true);
									setCursorFn((current) => {
										const index =
											current?.results === results ? current.index : 0;
										const offset = event.key === "ArrowDown" ? 1 : -1;
										return {
											results,
											index:
												matches.length === 0
													? 0
													: (index + offset + matches.length) %
														matches.length,
										};
									});
								})
								.with("Enter", () => {
									if (!open) return;

									event.preventDefault();
									if (matches[activeIndex] !== undefined)
										chooseFn(matches[activeIndex]);
								})
								.otherwise(() => undefined);
						}}
						{...readDataUiFn({
							dataUi: "EditorSearchComboboxInput",
							state: {
								density,
								invalid: error !== undefined,
							},
						})}
					/>
				</span>
			</span>
			{open && !disabled ? (
				<FloatingPortal>
					<span
						ref={refs.setFloating}
						style={floatingStyles}
						className="z-50 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 overflow-y-auto rounded-xl border border-control-border bg-[var(--ak-editor-background)] p-1.5 shadow-2xl data-[ui-virtual=true]:block data-[ui-virtual=true]:p-0"
						{...readDataUiFn({
							dataUi: "EditorSearchComboboxMenu",
							state: {
								virtual: virtualized,
							},
						})}
						{...getFloatingPropsFn()}
					>
						{matches.length === 0 && !searchPending ? (
							<span className="px-3 py-4 text-center text-xs text-muted">
								{emptyLabel}
							</span>
						) : null}
						{virtualized ? (
							<span
								className="relative block w-full"
								style={{
									height: virtualizer.getTotalSize(),
								}}
							>
								{resultOptions}
							</span>
						) : (
							resultOptions
						)}
					</span>
				</FloatingPortal>
			) : null}
		</EditorValueField>
	);
};
