// long-file: 323 lines; one picker: the input, selected preview and floating result menu render one controller session, and the option rows close over its cursor and choice.
import { Scrollable } from "~/primitive/ui/Scrollable";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { FloatingPortal } from "@floating-ui/react";
import { Search, SearchX, type LucideIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { useStudioSearchComboboxController } from "~studio/studio-control/ui/useStudioSearchComboboxController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { StudioDisabledInputClassName } from "~studio/studio-control/constant/StudioDisabledInputClassName";
import { Status } from "~/primitive/ui/Status";

interface StudioSearchComboboxProps<Value extends string | number>
	extends useStudioSearchComboboxController.Props<Value> {
	readonly clearLabel?: string;
	readonly density?: "default" | "compact";
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly description?: ReactNode;
	readonly emptyLabel: string;
	readonly emptyDescription?: ReactNode;
	readonly emptyIcon?: LucideIcon;
	readonly emptyAction?: ReactNode;
	readonly error?: string;
	readonly placeholder?: string;
	readonly required?: boolean;
	readonly optionContentLayout?: "inline" | "stacked";
	readonly renderOptionContentFn?: (option: StudioSearchOption<Value>) => ReactNode;
	readonly renderPreviewFn: (option: StudioSearchOption<Value>) => ReactNode;
	readonly renderSelectedPreviewFn?: (option: StudioSearchOption<Value> | undefined) => ReactNode;
}

/** One Fuse-backed picker shared by Item and Resource form fields. */
export const StudioSearchCombobox = <Value extends string | number>({
	clearLabel,
	density = "default",
	description,
	disabled = false,
	displaySelectedLabel = false,
	emptyLabel,
	emptyDescription,
	emptyIcon = SearchX,
	emptyAction,
	error,
	label,
	labelVisible = true,
	missingLabel,
	onBlurFn,
	onChangeFn,
	onClearFn,
	onInputChangeFn,
	optionContentLayout = "stacked",
	options,
	placeholder,
	required = false,
	renderOptionContentFn,
	renderPreviewFn,
	renderSelectedPreviewFn,
	searchFn,
	sortBy,
	value,
}: StudioSearchComboboxProps<Value>) => {
	const {
		selectedOption,
		query,
		open,
		matches,
		searchPending,
		activeIndex,
		virtualized,
		virtualOptions,
		menuHeight,
		floatingStyles,
		referenceRefFn,
		menuRefFn,
		measureOptionFn,
		getReferencePropsFn,
		getFloatingPropsFn,
		beginSearchFn,
		blurFn,
		updateQueryFn,
		keyDownFn,
		hoverOptionFn,
		chooseFn,
		clearFn,
	} = useStudioSearchComboboxController({
		disabled,
		displaySelectedLabel,
		missingLabel,
		options,
		searchFn,
		sortBy,
		value,
		onBlurFn,
		onChangeFn,
		onClearFn,
		onInputChangeFn,
	});
	const selectedPreview = renderSelectedPreviewFn?.(selectedOption);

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
						const { "data-ui": _dataUi, ...optionContentAttributes } = readDataUiFn({
							dataUi: "StudioSearchComboboxOption",
							state: {
								layout: optionContentLayout,
							},
						});
						return (
							<button
								data-action={`select ${option.label.toLowerCase()}`}
								key={option.id}
								ref={virtualized ? measureOptionFn : undefined}
								data-index={index}
								style={match(row)
									.with(
										{
											start: P.select(P.number),
										},
										(start) => ({
											transform: `translateY(${start}px)`,
										}),
									)
									.otherwise(() => undefined)}
								type="button"
								tabIndex={-1}
								disabled={searchPending}
								className="flex w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-lg px-2.5 py-2 text-left data-[ui-selected=false]:enabled:hover:bg-menu-hover data-[ui-selected=false]:data-[ui-active=true]:enabled:bg-menu-hover data-[ui-selected=true]:bg-selection data-[ui-selected=true]:enabled:hover:bg-menu-selected-hover data-[ui-selected=true]:data-[ui-active=true]:enabled:bg-menu-selected-hover data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-1.5 data-[ui-virtual=true]:w-[calc(100%-0.75rem)]"
								onMouseDown={(event) => event.preventDefault()}
								onMouseEnter={() => hoverOptionFn(index)}
								onClick={() => chooseFn(option)}
								{...readDataUiFn({
									dataUi: "StudioSearchComboboxOption",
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
										{...optionContentAttributes}
									>
										<span
											className="block truncate text-sm font-semibold text-foreground data-[ui-layout=inline]:shrink-0"
											{...optionContentAttributes}
										>
											{option.label}
										</span>
										{option.meta === undefined ? null : (
											<>
												<span
													className="hidden shrink-0 text-subtle data-[ui-layout=inline]:inline"
													{...optionContentAttributes}
												>
													·
												</span>
												<span
													className="mt-0.5 block truncate text-xs text-subtle data-[ui-layout=inline]:mt-0 data-[ui-layout=inline]:min-w-0 data-[ui-layout=inline]:flex-1 data-[ui-layout=inline]:text-sm"
													{...optionContentAttributes}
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
			measureOptionFn,
			hoverOptionFn,
		],
	);

	return (
		<StudioValueField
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
							dataUi: "StudioSearchSelectedPreview",
							state: {
								zoomable: selectedOption !== undefined,
							},
						})}
					>
						{selectedPreview}
					</span>
				)}
				<span
					ref={referenceRefFn}
					className="relative min-w-0 flex-1"
					{...getReferencePropsFn()}
				>
					<Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-subtle" />
					<SearchInput
						value={query}
						clearable={clearLabel === undefined || open}
						autoComplete="off"
						disabled={disabled}
						className={`min-h-[var(--ak-control-min-height)] w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] py-2 pl-9 text-sm text-foreground outline-none transition-colors placeholder:text-subtle data-[ui-invalid=true]:border-control-invalid data-[ui-density=compact]:h-9 data-[ui-density=compact]:min-h-9 data-[ui-density=compact]:py-1 ${StudioDisabledInputClassName}`}
						placeholder={placeholder ?? `Search ${label.toLocaleLowerCase()}…`}
						onBlur={blurFn}
						onValueChangeFn={updateQueryFn}
						onClick={beginSearchFn}
						onFocus={beginSearchFn}
						onKeyDown={keyDownFn}
						{...readDataUiFn({
							dataUi: "StudioSearchComboboxInput",
							state: {
								density,
								invalid: error !== undefined,
							},
						})}
					/>
				</span>
				{clearLabel === undefined ? null : (
					<StudioClearButton
						data-action={`clear ${label.toLowerCase()}`}
						title={clearLabel}
						disabled={
							disabled || value === "" || value === 0 || onClearFn === undefined
						}
						onClick={clearFn}
					/>
				)}
			</span>
			{open && !disabled ? (
				<FloatingPortal>
					{/* Bound the first virtualizer measurement before Floating UI refines the available height. */}
					<Scrollable
						as="div"
						ref={menuRefFn}
						style={floatingStyles}
						className={`${ModalStyle.panel} z-50 grid max-h-[560px] min-w-0 grid-cols-[minmax(0,1fr)] gap-1 p-1.5 data-[ui-virtual=true]:block data-[ui-virtual=true]:p-0`}
						{...readDataUiFn({
							dataUi: "StudioSearchComboboxMenu",
							state: {
								virtual: virtualized,
							},
						})}
						{...getFloatingPropsFn()}
					>
						{matches.length === 0 && !searchPending ? (
							<Status
								dataUi="StudioSearchComboboxEmpty"
								variant="flat"
								icon={options.length === 0 ? emptyIcon : SearchX}
								iconTone="primary"
								title={options.length === 0 ? emptyLabel : "No matches found"}
								description={
									options.length === 0
										? emptyDescription
										: "Try a different name or clear the search."
								}
								action={
									options.length === 0 && emptyAction !== undefined ? (
										// Keep the input focused until the action receives its click.
										<div onMouseDown={(event) => event.preventDefault()}>
											{emptyAction}
										</div>
									) : undefined
								}
							/>
						) : null}
						{virtualized ? (
							<span
								className="relative block w-full"
								style={{
									height: menuHeight,
								}}
							>
								{resultOptions}
							</span>
						) : (
							resultOptions
						)}
					</Scrollable>
				</FloatingPortal>
			) : null}
		</StudioValueField>
	);
};
