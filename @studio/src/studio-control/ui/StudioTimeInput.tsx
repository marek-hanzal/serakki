import { GameClock } from "~/game-time/constant/GameClock";
import { useState, type FocusEvent } from "react";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { readGameTimeInputFn } from "~studio/game-time/fn/readGameTimeInputFn";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { useStudioTimeWheel } from "~studio/studio-control/ui/useStudioTimeWheel";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type StudioTimeInputProps = {
	/** Game milliseconds for a clock, game minutes for a duration. */
	readonly time: number;
	readonly onBlurFn?: () => void;
	readonly disabled?: boolean;
	readonly invalid?: boolean;
	readonly className?: string;
	readonly name?: string;
	readonly title?: string;
	readonly dataUi?: string;
	readonly kind?: "clock" | "duration";
} & (
	| {
			readonly clearLabel?: string;
			readonly onChangeFn: (time: number) => void;
			readonly onCommitFn?: never;
	  }
	| {
			readonly clearLabel?: never;
			readonly onCommitFn: (time: number, event: FocusEvent<HTMLInputElement>) => void;
			readonly onChangeFn?: never;
	  }
);

/** Persisted fields publish every edit; live Board commands wait for Enter or blur. */
export const StudioTimeInput = ({
	time,
	clearLabel,
	onChangeFn,
	onCommitFn,
	onBlurFn,
	disabled = false,
	invalid = false,
	className = StudioInputClassName,
	name,
	title,
	dataUi = "StudioTimeInput",
	kind = "clock",
}: StudioTimeInputProps) => {
	const [draft, setDraftFn] = useState<{
		readonly text: string;
		readonly edited: boolean;
		readonly time: number;
	}>();
	// A persisted owner's reset retires local text; the live clock never overwrites an active edit.
	const retained = onChangeFn === undefined || Object.is(draft?.time, time) ? draft : undefined;
	const displayScale = kind === "duration" ? GameClock.MinuteMs : 1;
	const text =
		retained?.text ?? (Number.isNaN(time) ? "" : formatGameTimeFn(time * displayScale));
	const stepFn = (text: string, minutes: number) => {
		const current = readGameTimeInputFn(text, kind);
		if (current === undefined) return false;
		const next =
			kind === "duration"
				? Math.max(0, Math.min(GameClock.DayMs / GameClock.MinuteMs, current + minutes))
				: (current + minutes * GameClock.MinuteMs + GameClock.DayMs) % GameClock.DayMs;
		setDraftFn({
			text: formatGameTimeFn(next * displayScale),
			edited: true,
			time: next,
		});
		onChangeFn?.(next);
		return true;
	};
	const inputRefFn = useStudioTimeWheel(stepFn);
	const input = (
		<input
			ref={inputRefFn}
			type="text"
			value={text}
			name={name}
			autoComplete="off"
			spellCheck={false}
			disabled={disabled}
			title={title}
			className={`${className} data-[ui-clearable=true]:min-w-0 data-[ui-clearable=true]:flex-1`}
			{...readDataUiFn({
				dataUi,
				state: {
					clearable: clearLabel !== undefined,
					invalid,
				},
			})}
			onFocus={(event) => {
				if (onChangeFn === undefined)
					setDraftFn({
						text: event.currentTarget.value,
						time,
						edited: false,
					});
			}}
			onChange={(event) => {
				const text = event.currentTarget.value;
				const next = readGameTimeInputFn(text, kind) ?? Number.NaN;
				setDraftFn({
					text,
					edited: true,
					time: next,
				});
				// NaN follows StudioNumberControl's invalid-draft contract and blocks form admission.
				if (!disabled) onChangeFn?.(next);
			}}
			onKeyDown={(event) => {
				if (disabled) return;
				if (event.key === "Enter") {
					event.preventDefault();
					event.currentTarget.blur();
					return;
				}
				if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
				event.preventDefault();
				const step = (event.shiftKey ? 15 : 1) * (event.key === "ArrowUp" ? 1 : -1);
				stepFn(event.currentTarget.value, step);
			}}
			onBlur={(event) => {
				const next =
					retained?.edited === true
						? readGameTimeInputFn(retained.text, kind)
						: undefined;
				if (onChangeFn === undefined || retained === undefined || next !== undefined)
					setDraftFn(undefined);
				if (!disabled && next !== undefined) onCommitFn?.(next, event);
				onBlurFn?.();
			}}
		/>
	);
	if (clearLabel === undefined) return input;
	return (
		<div className="flex min-w-0 items-center gap-2">
			{input}
			<StudioClearButton
				data-action={`clear ${(title ?? "time").toLowerCase()}`}
				title={clearLabel}
				disabled={disabled || text === ""}
				onClick={() => {
					if (disabled || onChangeFn === undefined) return;
					setDraftFn(undefined);
					onChangeFn(Number.NaN);
				}}
			/>
		</div>
	);
};
