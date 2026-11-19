import { match, P } from "ts-pattern";
import { ModalStyle } from "~studio/ui/constant/ModalStyle";
import { ChevronDown } from "lucide-react";
import { FloatingPortal } from "@floating-ui/react";

import { Button } from "~studio/ui/ui/Button";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";

import { useStudioSelectController } from "./useStudioSelectController";

interface StudioSelectProps<Value extends string | number>
	extends useStudioSelectController.Props<Value> {
	readonly label: string;
	readonly actionLabel?: string;
	readonly fill?: boolean;
	readonly invalid?: boolean;
	readonly size?: "compact" | "control" | "large";
}

/** Replaces visually inconsistent native selects with the Studio's Floating UI menu. */
export const StudioSelect = <Value extends string | number>({
	label,
	actionLabel = label,
	disabled = false,
	fill = false,
	invalid = false,
	onChangeFn,
	options: sourceOptions,
	sortBy,
	size = "large",
	value,
}: StudioSelectProps<Value>) => {
	const {
		options,
		open,
		selectedOption,
		activeValue,
		virtualized,
		virtualOptions,
		menuHeight,
		measureOptionFn,
		floatingStyles,
		portalRoot,
		referenceRefFn,
		menuRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
		hoverOptionFn,
		keyDownFn,
		blurFn,
	} = useStudioSelectController({
		disabled,
		value,
		options: sourceOptions,
		sortBy,
		onChangeFn,
	});
	const SelectedIcon = selectedOption?.icon;
	const empty = value === undefined || value === "";
	const selectedLabel =
		selectedOption?.label ?? (empty ? "Choose an option…" : "Missing selection");

	return (
		<>
			<Button
				disabled={disabled}
				data-action={`choose ${actionLabel.toLowerCase()}`}
				ref={referenceRefFn}
				className="h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)] min-w-56 justify-between gap-3 border-control-border bg-[var(--ak-studio-background)] px-4 text-sm shadow-none data-[ui-invalid=true]:border-control-invalid data-[ui-fill=true]:w-full data-[ui-fill=true]:min-w-0 data-[ui-size=compact]:h-9 data-[ui-size=compact]:min-h-9 data-[ui-size=compact]:py-1 data-[ui-size=large]:h-12 data-[ui-size=large]:min-h-12"
				title={label}
				{...getReferencePropsFn({
					onKeyDown: keyDownFn,
					onBlur: blurFn,
				})}
				{...readDataUiFn({
					dataUi: "StudioSelectTrigger",
					state: {
						fill,
						size,
						invalid,
					},
				})}
			>
				<span className="flex min-w-0 items-center gap-2">
					{SelectedIcon === undefined ? null : (
						<SelectedIcon className="size-4 shrink-0 text-accent" />
					)}
					<span className="truncate">{selectedLabel}</span>
				</span>
				{selectedOption?.trailingLabel === undefined ? null : (
					<span className="ml-auto text-subtle tabular-nums">
						{selectedOption.trailingLabel}
					</span>
				)}
				<ChevronDown className="size-4 shrink-0 text-muted" />
			</Button>
			{open && !disabled ? (
				<FloatingPortal root={portalRoot}>
					<div
						ref={menuRefFn}
						className={`${ModalStyle.panel} z-50 grid max-h-[560px] gap-1 overflow-y-auto overscroll-contain p-1.5 data-[ui-virtual=true]:block data-[ui-virtual=true]:p-0`}
						{...readDataUiFn({
							dataUi: "StudioSelectMenu",
							state: {
								virtual: virtualized,
							},
						})}
						style={floatingStyles}
						{...getFloatingPropsFn()}
					>
						<div
							className="data-[ui-virtual=false]:contents relative w-full"
							{...readDataUiFn({
								dataUi: "StudioSelectOptions",
								state: {
									virtual: virtualized,
								},
							})}
							style={
								virtualized
									? {
											height: menuHeight,
										}
									: undefined
							}
						>
							{(virtualized
								? virtualOptions
								: options.map((_, index) => ({
										index,
									}))
							).map((row) => {
								const index = row.index;
								const option = options[index];
								if (option === undefined) return null;
								const Icon = option.icon;
								return (
									<button
										data-action={`select ${actionLabel.toLowerCase()} ${option.value}`}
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
										className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold data-[ui-selected=false]:enabled:hover:bg-menu-hover data-[ui-selected=false]:data-[ui-active=true]:bg-menu-hover data-[ui-selected=true]:enabled:hover:bg-menu-selected-hover disabled:cursor-not-allowed disabled:opacity-50 data-[ui-selected=false]:text-foreground data-[ui-selected=true]:bg-selection data-[ui-selected=true]:text-accent data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-1.5 data-[ui-virtual=true]:w-[calc(100%-0.75rem)]"
										disabled={disabled || option.disabled}
										key={option.value}
										onClick={() => chooseFn(option.value)}
										onMouseDown={(event) => event.preventDefault()}
										onMouseEnter={() => hoverOptionFn(option.value)}
										type="button"
										tabIndex={-1}
										{...readDataUiFn({
											dataUi: "StudioSelectOption",
											state: {
												selected: option.value === value,
												active: option.value === activeValue,
												virtual: virtualized,
											},
										})}
									>
										<span className="flex min-w-0 items-start gap-3">
											{Icon === undefined ? null : (
												<Icon className="mt-0.5 size-4 shrink-0 text-accent" />
											)}
											<span className="grid min-w-0 gap-0.5">
												<span>{option.label}</span>
												{option.description === undefined ? null : (
													<span className="text-xs font-normal leading-5 text-muted">
														{option.description}
													</span>
												)}
											</span>
										</span>
										{option.trailingLabel === undefined ? null : (
											<span className="ml-auto text-subtle tabular-nums">
												{option.trailingLabel}
											</span>
										)}
										{index < 9 ? (
											<kbd className="ml-auto shrink-0 font-sans text-xs font-normal tabular-nums text-muted">
												{index + 1}
											</kbd>
										) : null}
									</button>
								);
							})}
						</div>
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};
