import { Clock3, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useMemo, useState } from "react";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { Button } from "~/ui/ui/Button";

interface StudioBoardTimeControlProps {
	readonly disabled: boolean;
	readonly time: GameTimeSchema.Type;
	readonly onChangeFn: (time: GameTimeSchema.Type) => void;
}

const readEnteredTimeFn = (value: string): GameTimeSchema.Type | undefined => {
	const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
	if (match === null) return undefined;
	const hours = Number(match[1]);
	return hours < 24 ? hours * 60 + Number(match[2] ?? 0) : undefined;
};

/** Edits live Board time; the runtime remains the clock and the project start is untouched. */
export const StudioBoardTimeControl = ({
	disabled,
	time,
	onChangeFn,
}: StudioBoardTimeControlProps) => {
	const [draft, setDraftFn] = useState<string>();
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
	const value = `${String(Math.floor(time / 60)).padStart(2, "0")}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
	return (
		<div
			className="mr-2 flex shrink-0 items-center gap-1"
			data-ui="StudioBoardTime"
		>
			<input
				type="text"
				value={draft ?? value}
				autoComplete="off"
				spellCheck={false}
				disabled={disabled}
				title="Board time"
				data-ui="StudioBoardTimeInput"
				className="h-9 w-28 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-2 text-sm text-foreground tabular-nums outline-none disabled:cursor-not-allowed disabled:opacity-50"
				onChange={(event) => setDraftFn(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") event.currentTarget.blur();
				}}
				onBlur={(event) => {
					const next = draft === undefined ? undefined : readEnteredTimeFn(draft);
					setDraftFn(undefined);
					// Choosing a phase replaces this draft instead of admitting two competing commands.
					if (event.currentTarget.parentElement?.contains(event.relatedTarget)) return;
					if (!disabled && next !== undefined) onChangeFn(next);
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
