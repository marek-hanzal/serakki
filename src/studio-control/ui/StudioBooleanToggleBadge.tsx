import { Info, type LucideIcon } from "lucide-react";

import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { selectableClassName } from "~/ui/constant/selectableClassName";
import type { ReactNode } from "react";

interface StudioBooleanToggleBadgeProps {
	readonly checked: boolean;
	readonly checkedIcon: LucideIcon;
	readonly description: ReactNode;
	readonly label: string;
	readonly onChangeFn: (checked: boolean) => void;
	readonly uncheckedIcon: LucideIcon;
}

/** Shared state-labelled boolean badge used by every Studio form layer. */
export const StudioBooleanToggleBadge = ({
	checked,
	checkedIcon,
	description,
	label,
	onChangeFn,
	uncheckedIcon,
}: StudioBooleanToggleBadgeProps) => {
	const Icon = checked ? checkedIcon : uncheckedIcon;
	return (
		<div
			className={`inline-flex min-w-0 items-center rounded-full border ${selectableClassName}`}
			{...readDataUiFn({
				dataUi: "StudioBooleanToggleBadge",
				state: {
					selected: checked,
				},
			})}
		>
			<button
				data-action={`${checked ? "disable" : "enable"} ${label.toLowerCase()}`}
				type="button"
				className="inline-flex min-h-9 cursor-pointer items-center gap-2 py-1.5 pl-3 pr-1 text-xs font-semibold text-inherit"
				onClick={() => onChangeFn(!checked)}
			>
				<Icon className="size-4" />
				{label}
			</button>
			<Tooltip content={description}>
				<button
					data-action={`show help for ${label.toLowerCase()}`}
					type="button"
					tabIndex={-1}
					data-ui="StudioInfoTooltip"
					className="grid size-8 min-h-0 min-w-0 shrink-0 cursor-help place-items-center rounded-full border-0 bg-transparent p-0 text-current hover:text-current"
					onClick={(event) => {
						event.preventDefault();
						event.stopPropagation();
					}}
				>
					<Info className="size-4" />
				</button>
			</Tooltip>
		</div>
	);
};
