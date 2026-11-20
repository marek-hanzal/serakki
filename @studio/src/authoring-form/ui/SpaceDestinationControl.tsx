import { useSpaceDestinationController } from "~studio/authoring-form/ui/useSpaceDestinationController";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import type { ReactNode } from "react";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Backpack, History, Map as MapIcon } from "lucide-react";

interface SpaceDestinationControlProps extends useSpaceDestinationController.Props {
	readonly description?: ReactNode;
	readonly error?: string;
	readonly kindEditable?: boolean;
	readonly trailing?: ReactNode;
	readonly layout?: "stacked" | "columns";
}

/** Shared authored destination choice for navigation outcomes and receiver transport. */
export const SpaceDestinationControl = ({
	value,
	onChangeFn,
	description,
	error,
	kindEditable = true,
	trailing,
	layout = "stacked",
}: SpaceDestinationControlProps) => {
	const { kind, spaces, changeKindFn, changeSpaceFn } = useSpaceDestinationController({
		value,
		onChangeFn,
	});
	const destination =
		value === "previous" ? null : (
			<SpaceSelector
				spaces={spaces}
				value={value.spaceUid}
				onChangeFn={changeSpaceFn}
				error={error}
			/>
		);
	return (
		<div
			className="grid min-w-0 content-start items-start gap-1.5 data-[ui-layout=columns]:grid-cols-2 data-[ui-layout=columns]:gap-x-[var(--ak-panel-padding)]"
			{...readDataUiFn({
				dataUi: "SpaceDestinationControl",
				state: {
					layout,
				},
			})}
		>
			{kindEditable ? (
				<StudioChoiceControl
					label="Target space"
					description={description}
					error={value === "previous" ? error : undefined}
					value={kind}
					options={[
						{
							value: "space",
							label: "Space",
							icon: MapIcon,
							description: "Use the selected global Space.",
						},
						{
							value: "previous",
							label: "Previous Space",
							icon: History,
							description: "Use the last Space left.",
						},
						{
							value: "inventory",
							label: "Inventory",
							icon: Backpack,
							description: "Use the selected Space as an Item-owned Inventory.",
						},
					]}
					onChangeFn={changeKindFn}
				/>
			) : null}
			{kindEditable || kind !== "previous" ? (
				<div
					className={
						kindEditable
							? "min-w-0 min-h-[calc(1.25rem+var(--ak-control-min-height))]"
							: "min-w-0"
					}
				>
					{destination}
					{trailing}
				</div>
			) : null}
		</div>
	);
};
