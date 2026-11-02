import { ModalStyle } from "~/ui/constant/ModalStyle";
import { ChevronDown } from "lucide-react";
import { FloatingPortal } from "@floating-ui/react";

import { Button } from "~/ui/ui/Button";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

import { useStudioSelectController } from "./useStudioSelectController";

interface StudioSelectProps<Value extends string> extends useStudioSelectController.Props<Value> {
	readonly label: string;
	readonly actionLabel?: string;
	readonly invalid?: boolean;
	readonly size?: "compact" | "control" | "large";
}

/** Replaces visually inconsistent native selects with the Studio's Floating UI menu. */
export const StudioSelect = <Value extends string>({
	label,
	actionLabel = label,
	disabled = false,
	invalid = false,
	onChangeFn,
	options,
	size = "large",
	value,
}: StudioSelectProps<Value>) => {
	const {
		open,
		selectedOption,
		activeValue,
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
		options,
		onChangeFn,
	});
	const SelectedIcon = selectedOption?.icon;

	return (
		<>
			<Button
				disabled={disabled}
				data-action={`choose ${actionLabel.toLowerCase()}`}
				ref={referenceRefFn}
				className="h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)] min-w-56 justify-between gap-3 border-control-border bg-[var(--ak-studio-background)] px-4 text-sm shadow-none data-[ui-invalid=true]:border-control-invalid data-[ui-size=compact]:h-9 data-[ui-size=compact]:min-h-9 data-[ui-size=compact]:py-1 data-[ui-size=large]:h-12 data-[ui-size=large]:min-h-12"
				title={label}
				{...getReferencePropsFn({
					onKeyDown: keyDownFn,
					onBlur: blurFn,
				})}
				{...readDataUiFn({
					dataUi: "StudioSelectTrigger",
					state: {
						size,
						invalid,
					},
				})}
			>
				<span className="flex min-w-0 items-center gap-2">
					{SelectedIcon === undefined ? null : (
						<SelectedIcon className="size-4 shrink-0" />
					)}
					<span>{selectedOption?.label ?? value}</span>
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
						className={`${ModalStyle.panel} z-50 grid gap-1 p-1.5`}
						data-ui="StudioSelectMenu"
						style={floatingStyles}
						{...getFloatingPropsFn()}
					>
						{options.map((option) => {
							const Icon = option.icon;
							return (
								<button
									data-action={`select ${actionLabel.toLowerCase()} ${option.value}`}
									className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold data-[ui-selected=false]:enabled:hover:bg-menu-hover data-[ui-selected=false]:data-[ui-active=true]:bg-menu-hover data-[ui-selected=true]:enabled:hover:bg-menu-selected-hover disabled:cursor-not-allowed disabled:opacity-50 data-[ui-selected=false]:text-foreground data-[ui-selected=true]:bg-selection data-[ui-selected=true]:text-accent"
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
										},
									})}
								>
									<span className="flex min-w-0 items-start gap-3">
										{Icon === undefined ? null : (
											<Icon className="mt-0.5 size-4 shrink-0" />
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
								</button>
							);
						})}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};
