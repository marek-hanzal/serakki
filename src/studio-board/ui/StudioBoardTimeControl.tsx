import { Clock3, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useMemo } from "react";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { Button } from "~/ui/ui/Button";

interface StudioBoardTimeControlProps {
	readonly disabled: boolean;
	readonly time: GameTimeSchema.Type;
	readonly onChangeFn: (time: GameTimeSchema.Type) => void;
}

/** Edits live Board time; the runtime remains the clock and the project start is untouched. */
export const StudioBoardTimeControl = ({
	disabled,
	time,
	onChangeFn,
}: StudioBoardTimeControlProps) => {
	const options = useMemo(
		() => [
			{
				id: "dawn",
				label: "Dawn",
				description: "06:00",
				icon: <Sunrise className="size-4" />,
				disabled,
				onSelectFn: () => onChangeFn(360),
			},
			{
				id: "noon",
				label: "Noon",
				description: "12:00",
				icon: <Sun className="size-4" />,
				disabled,
				onSelectFn: () => onChangeFn(720),
			},
			{
				id: "dusk",
				label: "Dusk",
				description: "18:00",
				icon: <Sunset className="size-4" />,
				disabled,
				onSelectFn: () => onChangeFn(1080),
			},
			{
				id: "midnight",
				label: "Midnight",
				description: "00:00",
				icon: <Moon className="size-4" />,
				disabled,
				onSelectFn: () => onChangeFn(0),
			},
		],
		[
			disabled,
			onChangeFn,
		],
	);

	return (
		<div
			className="mr-2 flex shrink-0 items-center gap-1"
			data-ui="StudioBoardTime"
		>
			<StudioTimeInput
				time={time}
				disabled={disabled}
				title="Board time"
				dataUi="StudioBoardTimeInput"
				className="h-9 w-28 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-2 text-sm text-foreground tabular-nums outline-none disabled:cursor-not-allowed disabled:opacity-50"
				onCommitFn={(next, event) => {
					// Choosing a phase replaces this draft instead of admitting two competing commands.
					if (event.currentTarget.parentElement?.contains(event.relatedTarget)) return;
					onChangeFn(next);
				}}
			/>
			<ActionMenu
				options={options}
				renderTriggerFn={(props) => (
					<Button
						{...props}
						type="button"
						data-action="choose studio board time phase"
						title="Time shortcuts"
						disabled={disabled}
						className="h-9 min-h-9 px-2"
					>
						<Clock3 className="size-4" />
					</Button>
				)}
			/>
		</div>
	);
};
