import { Scrollable } from "~/ui/ui/Scrollable";
import { ChevronDown, Info } from "lucide-react";
import { cloneElement, type ReactNode } from "react";

import { segmentedControlClassName } from "~/ui/constant/segmentedControlClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { Tooltip } from "~/ui/ui/Tooltip";

interface SegmentedControlOption<Value extends string> {
	readonly icon?: ReactNode;
	readonly description?: ReactNode;
	readonly disabled?: boolean;
	readonly label: ReactNode;
	readonly actionLabel?: string;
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
	<Scrollable
		axis="horizontal"
		className={`${segmentedControlClassName.frame} ${fill ? "flex w-full" : "inline-flex w-fit max-w-full self-start"} ${segmentedControlClassName.frameSize[size]}`}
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
					data-action={`${option.menuOptions === undefined ? "select" : "open options for"} ${option.actionLabel?.toLowerCase() ?? (typeof option.label === "string" ? option.label.toLowerCase() : option.value)}`}
					key={option.value}
					type="button"
					className={`group/shortcut ${segmentedControlClassName.option} ${disabledTooltipReference ? "w-full pointer-events-none" : overlapClassName} ${edgeClassName} ${fill ? "flex-1" : ""} ${segmentedControlClassName.optionSize[size]}`}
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
	</Scrollable>
);
