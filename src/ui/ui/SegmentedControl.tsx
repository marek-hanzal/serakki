import { ChevronDown, Info } from "lucide-react";
import { cloneElement, type ReactNode } from "react";

import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ActionMenu, type ActionMenuOption } from "~/ui/ui/ActionMenu";
import { Tooltip } from "~/ui/ui/Tooltip";

interface SegmentedControlOption<Value extends string> {
	readonly icon?: ReactNode;
	readonly description?: ReactNode;
	readonly disabled?: boolean;
	readonly label: ReactNode;
	readonly menuOptions?: readonly ActionMenuOption[];
	readonly value: Value;
}

interface SegmentedControlProps<Value extends string> {
	readonly dataUi: string;
	readonly disabled?: boolean;
	readonly fill?: boolean;
	readonly invalid?: boolean;
	readonly onChangeFn: (value: Value) => void;
	readonly optionDataUi: string;
	readonly options: ReadonlyArray<SegmentedControlOption<Value>>;
	readonly pending?: boolean;
	readonly size?: "compact" | "default" | "large";
	readonly value: Value | undefined;
}

const SegmentedControlSizeClassName = {
	compact: "min-h-9 px-3 py-1.5 text-xs",
	default: "h-full min-h-0 px-3 py-0 text-sm",
	large: "h-full min-h-0 px-4 py-0 text-sm",
} as const;

const SegmentedControlFrameSizeClassName = {
	compact: "",
	default: "h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)]",
	large: "h-12 min-h-12",
} as const;

/** Renders one canonical mutually exclusive control with input-aligned framing. */
export const SegmentedControl = <Value extends string>({
	dataUi,
	disabled = false,
	fill = false,
	invalid = false,
	onChangeFn,
	optionDataUi,
	options,
	pending = false,
	size = "default",
	value,
}: SegmentedControlProps<Value>) => (
	<div
		className={`group/segmented ${fill ? "flex w-full" : "inline-flex w-fit max-w-full self-start"} ${SegmentedControlFrameSizeClassName[size]} min-w-0 overflow-x-auto rounded-lg bg-canvas/70`}
		{...readDataUiFn({
			dataUi,
			state: {
				fill,
				invalid,
			},
		})}
	>
		{options.map((option, optionIndex) => {
			const optionDisabled = disabled || pending || option.disabled === true;
			const disabledTooltipReference = optionDisabled && option.description !== undefined;
			const overlapClassName = optionIndex === 0 ? "" : "-ml-px";
			const edgeClassName = `${optionIndex === 0 ? "rounded-l-md" : ""} ${optionIndex === options.length - 1 ? "rounded-r-md" : ""}`;
			const button = (
				<button
					key={option.value}
					type="button"
					className={`group/shortcut relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-none border border-control-border bg-secondary-subtle font-semibold text-muted transition-[background-color,border-color,color,opacity] duration-[var(--ak-list-row-transition-duration)] ease-[var(--ak-list-row-transition-easing)] group-data-[ui-invalid=true]/segmented:border-control-invalid enabled:hover:z-2 enabled:hover:bg-secondary-hover enabled:hover:text-secondary-foreground group-data-[ui-invalid=false]/segmented:enabled:hover:border-control-selected data-[ui-selected=true]:enabled:hover:bg-secondary-selected data-[ui-selected=true]:z-1 group-data-[ui-invalid=false]/segmented:data-[ui-selected=true]:border-control-selected data-[ui-selected=true]:bg-secondary-selected data-[ui-selected=true]:text-secondary-foreground data-[ui-pending=true]:cursor-progress data-[ui-pending=true]:opacity-60 data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-50 ${disabledTooltipReference ? "w-full pointer-events-none" : overlapClassName} ${edgeClassName} ${fill ? "flex-1" : ""} ${SegmentedControlSizeClassName[size]}`}
					disabled={optionDisabled}
					onClick={
						option.menuOptions === undefined
							? () => onChangeFn(option.value)
							: undefined
					}
					{...readDataUiFn({
						dataUi: optionDataUi,
						state: {
							disabled: optionDisabled,
							pending,
							selected: option.value === value,
							value: option.value,
						},
					})}
				>
					{option.icon}
					{option.label}
					{option.menuOptions === undefined ? null : (
						<ChevronDown className="size-3.5 opacity-70" />
					)}
					{option.description === undefined ? null : (
						<Info className="size-3.5 opacity-70" />
					)}
				</button>
			);
			if (option.menuOptions !== undefined)
				return (
					<ActionMenu
						key={option.value}
						options={option.menuOptions}
						renderTriggerFn={(props) => cloneElement(button, props)}
					/>
				);
			if (option.description === undefined) return button;
			return disabledTooltipReference ? (
				<Tooltip
					content={option.description}
					key={option.value}
				>
					<span
						className={`${overlapClassName} inline-flex shrink-0 cursor-not-allowed ${fill ? "flex-1" : ""}`}
					>
						{button}
					</span>
				</Tooltip>
			) : (
				<Tooltip
					content={option.description}
					key={option.value}
				>
					{button}
				</Tooltip>
			);
		})}
	</div>
);
