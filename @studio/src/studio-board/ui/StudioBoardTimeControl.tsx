import { GameClock } from "~/game-time/constant/GameClock";
import { Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useRef, useState } from "react";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";

interface StudioBoardTimeControlProps {
	readonly disabled: boolean;
	readonly time: GameTimeSchema.Type;
	readonly onChangeFn: (time: GameTimeSchema.Type) => void;
}

const presets = [
	{
		id: "dawn",
		label: "Dawn",
		time: 6 * GameClock.HourMs,
		Icon: Sunrise,
	},
	{
		id: "noon",
		label: "Noon",
		time: 12 * GameClock.HourMs,
		Icon: Sun,
	},
	{
		id: "dusk",
		label: "Dusk",
		time: 18 * GameClock.HourMs,
		Icon: Sunset,
	},
	{
		id: "midnight",
		label: "Midnight",
		time: 0,
		Icon: Moon,
	},
] as const;

/**
 * Edits live Board time; the runtime remains the clock and the project start is untouched. A time
 * typed before focus moves onto a preset is held: choosing the preset discards it, and focus leaving
 * the presets commits it.
 */
export const StudioBoardTimeControl = ({
	disabled,
	time,
	onChangeFn,
}: StudioBoardTimeControlProps) => {
	const presetsRef = useRef<HTMLDivElement>(null);
	const [typed, setTypedFn] = useState<{
		readonly time: GameTimeSchema.Type;
		readonly onChangeFn: StudioBoardTimeControlProps["onChangeFn"];
	}>();
	const held = !disabled && typed?.onChangeFn === onChangeFn ? typed : undefined;

	return (
		<div
			className="mr-2 flex shrink-0 items-center gap-1"
			data-ui="StudioBoardTime"
		>
			<StudioTimeInput
				time={held?.time ?? time}
				disabled={disabled}
				title="Board time"
				dataUi="StudioBoardTimeInput"
				className="h-9 w-28 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-2 text-sm text-foreground tabular-nums outline-none disabled:cursor-not-allowed disabled:opacity-50"
				onCommitFn={(next, event) => {
					if (
						event.relatedTarget instanceof Node &&
						presetsRef.current?.contains(event.relatedTarget)
					) {
						setTypedFn({
							time: next,
							onChangeFn,
						});
						return;
					}
					onChangeFn(next);
				}}
			/>
			<div
				ref={presetsRef}
				className="flex items-center"
				onBlur={(event) => {
					if (
						held === undefined ||
						(event.relatedTarget instanceof Node &&
							event.currentTarget.contains(event.relatedTarget))
					)
						return;
					setTypedFn(undefined);
					onChangeFn(held.time);
				}}
			>
				{presets.map(({ id, label, time: presetTime, Icon }) => (
					<Tooltip
						key={id}
						content={`${label} · ${formatGameTimeFn(presetTime)}`}
					>
						<LinkButton
							data-action={`choose ${id}`}
							className="inline-flex size-9 shrink-0 items-center justify-center"
							disabled={disabled}
							onClick={() => {
								setTypedFn(undefined);
								onChangeFn(presetTime);
							}}
						>
							<Icon className="size-4" />
						</LinkButton>
					</Tooltip>
				))}
			</div>
		</div>
	);
};
