import { ModalStyle } from "~/ui/constant/ModalStyle";
import { ChevronDown } from "lucide-react";
import { FloatingPortal } from "@floating-ui/react";

import { Button } from "~/ui/ui/Button";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

import { useStudioSelectController } from "./useStudioSelectController";

interface StudioSelectProps<Value extends string> extends useStudioSelectController.Props<Value> {
	readonly label: string;
	readonly actionLabel?: string;
	readonly disabled?: boolean;
	readonly size?: "compact" | "control" | "large";
}

/** Replaces visually inconsistent native selects with the Studio's Floating UI menu. */
export const StudioSelect = <Value extends string>({
	label,
	actionLabel = label,
	disabled = false,
	onChangeFn,
	options,
	size = "large",
	value,
}: StudioSelectProps<Value>) => {
	const {
		open,
		selectedOption,
		floatingStyles,
		portalRoot,
		referenceRefFn,
		menuRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
	} = useStudioSelectController({
		value,
		options,
		onChangeFn,
	});

	return (
		<>
			<Button
				disabled={disabled}
				data-action={`choose ${actionLabel.toLowerCase()}`}
				ref={referenceRefFn}
				className="h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)] min-w-56 justify-between gap-3 border-control-border bg-[var(--ak-studio-background)] px-4 text-sm shadow-none data-[ui-size=compact]:h-9 data-[ui-size=compact]:min-h-9 data-[ui-size=compact]:py-1 data-[ui-size=large]:h-12 data-[ui-size=large]:min-h-12"
				title={label}
				{...getReferencePropsFn()}
				{...readDataUiFn({
					dataUi: "StudioSelectTrigger",
					state: {
						size,
					},
				})}
			>
				<span>{selectedOption?.label ?? value}</span>
				{selectedOption?.trailingLabel === undefined ? null : (
					<span className="ml-auto text-subtle tabular-nums">
						{selectedOption.trailingLabel}
					</span>
				)}
				<ChevronDown className="size-4 shrink-0 text-muted" />
			</Button>
			{open ? (
				<FloatingPortal root={portalRoot}>
					<div
						ref={menuRefFn}
						className={`${ModalStyle.panel} z-50 grid gap-1 p-1.5`}
						data-ui="StudioSelectMenu"
						style={floatingStyles}
						{...getFloatingPropsFn()}
					>
						{options.map((option) => (
							<button
								data-action={`select ${actionLabel.toLowerCase()} ${option.value}`}
								className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold data-[ui-selected=false]:enabled:hover:bg-surface-raised data-[ui-selected=true]:enabled:hover:bg-selection-hover disabled:cursor-not-allowed disabled:opacity-50 data-[ui-selected=false]:text-foreground data-[ui-selected=true]:bg-selection data-[ui-selected=true]:text-accent"
								disabled={disabled || option.disabled}
								key={option.value}
								onClick={() => chooseFn(option.value)}
								type="button"
								{...readDataUiFn({
									dataUi: "StudioSelectOption",
									state: {
										selected: option.value === value,
									},
								})}
							>
								<span>{option.label}</span>
								{option.trailingLabel === undefined ? null : (
									<span className="ml-auto text-subtle tabular-nums">
										{option.trailingLabel}
									</span>
								)}
							</button>
						))}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};
