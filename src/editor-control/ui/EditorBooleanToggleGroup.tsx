import { ChevronDown, Info } from "lucide-react";
import { cloneElement, type ReactNode } from "react";

import { segmentedControlClassName } from "~/ui/constant/segmentedControlClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

interface EditorBooleanToggleGroupOption {
	readonly icon?: ReactNode;
	readonly description: ReactNode;
	readonly label: string;
	readonly menuOptions?: readonly ActionMenuOption[];
	readonly onChangeFn: (selected: boolean) => void;
	readonly selected: boolean;
	readonly value: string;
}

/** Groups independent boolean buttons in the Editor's canonical segmented frame. */
export const EditorBooleanToggleGroup = ({
	options,
}: {
	readonly options: ReadonlyArray<EditorBooleanToggleGroupOption>;
}) => (
	<div
		className={`${segmentedControlClassName.frame} inline-flex w-fit max-w-full self-start ${segmentedControlClassName.frameSize.default}`}
		{...readDataUiFn({
			dataUi: "EditorBooleanToggleGroup",
			state: {
				invalid: false,
			},
		})}
	>
		{options.map((option, optionIndex) => {
			const overlapClassName = optionIndex === 0 ? "" : "-ml-px";
			const button = (
				<button
					data-action={`${option.menuOptions === undefined ? "toggle" : "open options for"} ${option.value}`}
					key={option.value}
					type="button"
					className={`${segmentedControlClassName.option} ${segmentedControlClassName.optionSize.default} ${overlapClassName} ${optionIndex === 0 ? "rounded-l-md" : ""} ${optionIndex === options.length - 1 ? "rounded-r-md" : ""}`}
					onClick={
						option.menuOptions === undefined
							? () => option.onChangeFn(!option.selected)
							: undefined
					}
					{...readDataUiFn({
						dataUi: "EditorBooleanToggleGroupOption",
						state: {
							selected: option.selected,
							value: option.value,
						},
					})}
				>
					{option.icon}
					{option.label}
					{option.menuOptions === undefined ? (
						<Info className="size-3.5 opacity-70" />
					) : (
						<ChevronDown className="size-3.5 opacity-70" />
					)}
				</button>
			);
			return option.menuOptions === undefined ? (
				<Tooltip
					content={option.description}
					key={option.value}
				>
					{button}
				</Tooltip>
			) : (
				<ActionMenu
					key={option.value}
					options={option.menuOptions}
					renderTriggerFn={(props) => cloneElement(button, props)}
				/>
			);
		})}
	</div>
);
