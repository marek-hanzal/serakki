import { Undo2 } from "lucide-react";
import { useState, type FocusEvent } from "react";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { readGameTimeInputFn } from "~/game-time/fn/readGameTimeInputFn";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

type StudioTimeInputProps = {
	readonly time: GameTimeSchema.Type;
	readonly onBlurFn?: () => void;
	readonly disabled?: boolean;
	readonly className?: string;
	readonly name?: string;
	readonly title?: string;
	readonly dataUi?: string;
} & (
	| {
			readonly clearLabel?: string;
			readonly onChangeFn: (time: number) => void;
			readonly onCommitFn?: never;
	  }
	| {
			readonly clearLabel?: never;
			readonly onCommitFn: (
				time: GameTimeSchema.Type,
				event: FocusEvent<HTMLInputElement>,
			) => void;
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
	className = StudioInputClassName,
	name,
	title,
	dataUi = "StudioTimeInput",
}: StudioTimeInputProps) => {
	const [draft, setDraftFn] = useState<{
		readonly text: string;
		readonly time: number;
	}>();
	// A persisted owner's reset retires local text; the live clock never overwrites an active edit.
	const retained = onChangeFn === undefined || Object.is(draft?.time, time) ? draft : undefined;
	const text = retained?.text ?? (Number.isNaN(time) ? "" : formatGameTimeFn(time));
	const input = (
		<input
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
				},
			})}
			onChange={(event) => {
				const text = event.currentTarget.value;
				const next = readGameTimeInputFn(text) ?? Number.NaN;
				setDraftFn({
					text,
					time: next,
				});
				// NaN follows StudioNumericControl's invalid-draft contract and blocks form admission.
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
				const current = readGameTimeInputFn(event.currentTarget.value);
				if (current === undefined) return;
				const step = (event.shiftKey ? 15 : 1) * (event.key === "ArrowUp" ? 1 : -1);
				const next = (current + step + 1440) % 1440;
				setDraftFn({
					text: formatGameTimeFn(next),
					time: next,
				});
				onChangeFn?.(next);
			}}
			onBlur={(event) => {
				const next =
					retained === undefined ? undefined : readGameTimeInputFn(retained.text);
				if (onChangeFn === undefined || retained === undefined || next !== undefined)
					setDraftFn(undefined);
				if (!disabled && next !== undefined) onCommitFn?.(next, event);
				onBlurFn?.();
			}}
		/>
	);
	if (clearLabel === undefined) return input;
	return (
		<div className="flex min-w-0 items-center gap-3">
			{input}
			<StudioIconButton
				type="button"
				data-action={`clear ${(title ?? "time").toLowerCase()}`}
				title={clearLabel}
				disabled={disabled || text === ""}
				onClick={() => {
					if (disabled || onChangeFn === undefined) return;
					setDraftFn(undefined);
					onChangeFn(Number.NaN);
				}}
			>
				<Undo2 className="size-4" />
			</StudioIconButton>
		</div>
	);
};
