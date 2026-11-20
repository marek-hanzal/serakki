import { useState } from "react";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { useStudioTimeWheel } from "~studio/studio-control/ui/useStudioTimeWheel";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Bare numbers are seconds; colon notation has unbounded minutes and a seconds part below 60. */
const readDurationInputFn = (text: string) => {
	const match = /^([+-]?)(?:(\d+):([0-5]\d(?:[.,]\d*)?)|(\d+(?:[.,]\d*)?|[.,]\d+))$/.exec(
		text.trim(),
	);
	if (match === null) return Number.NaN;
	const seconds = Number((match[3] ?? match[4]).replace(",", "."));
	const sign = match[1] === "-" ? -1 : 1;
	const value = Math.round(sign * (Number(match[2] ?? 0) * 60 + seconds) * 1000);
	return Number.isSafeInteger(value) ? value : Number.NaN;
};

const formatDurationInputFn = (value: number) => {
	if (!Number.isSafeInteger(value)) return "";
	const milliseconds = Math.abs(value);
	const minutes = String(Math.floor(milliseconds / 60_000)).padStart(2, "0");
	const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, "0");
	const fraction = String(milliseconds % 1000)
		.padStart(3, "0")
		.replace(/0+$/, "");
	return `${value < 0 ? "-" : ""}${minutes}:${seconds}${fraction === "" ? "" : `.${fraction}`}`;
};

/** Only draft text is local; authored values remain whole milliseconds, including invalid NaN drafts. */
export const StudioDurationControl = ({
	clearLabel,
	description,
	disabled = false,
	error,
	label,
	min,
	name,
	onBlurFn,
	onChangeFn,
	required = true,
	step = 1000,
	value,
}: StudioValueControlProps.Named & {
	readonly clearLabel?: string;
	readonly disabled?: boolean;
	readonly min?: number;
	readonly step?: number;
	readonly value: number;
	readonly onChangeFn: (milliseconds: number) => void;
}) => {
	const [draft, setDraftFn] = useState<{
		readonly text: string;
		readonly value: number;
	}>();
	// A form reset retires text that no longer belongs to the owner's canonical draft.
	const retained = Object.is(draft?.value, value) ? draft : undefined;
	const text = retained?.text ?? formatDurationInputFn(value);
	const syntaxError =
		retained !== undefined && Number.isNaN(value)
			? "Enter a duration as mm:ss or seconds."
			: undefined;
	const rangeError =
		min !== undefined && value < min
			? `Enter at least ${formatDurationInputFn(min)}.`
			: undefined;
	const inputError = syntaxError ?? rangeError ?? error;
	const stepFn = (text: string, milliseconds: number) => {
		const current = readDurationInputFn(text);
		if (Number.isNaN(current)) return false;
		const next = Math.max(min ?? Number.NEGATIVE_INFINITY, current + milliseconds);
		if (!Number.isSafeInteger(next)) return false;
		setDraftFn({
			text: formatDurationInputFn(next),
			value: next,
		});
		onChangeFn(next);
		return true;
	};
	const inputRefFn = useStudioTimeWheel((text, minutes) => stepFn(text, minutes * 60_000));
	return (
		<StudioValueField
			dataUi="StudioDurationControl"
			description={description}
			error={inputError}
			label={label}
			required={required}
		>
			<div className="flex min-w-0 items-center gap-2">
				<input
					ref={inputRefFn}
					type="text"
					name={name}
					value={text}
					placeholder="mm:ss"
					title="Minutes:seconds, or seconds without a colon. Fractions of a second are supported."
					autoComplete="off"
					spellCheck={false}
					disabled={disabled}
					className={`${StudioInputClassName} min-w-0 flex-1 tabular-nums`}
					{...readDataUiFn({
						dataUi: "StudioDurationControlInput",
						state: {
							invalid: inputError !== undefined,
						},
					})}
					onChange={(event) => {
						if (disabled) return;
						const text = event.currentTarget.value;
						const next = readDurationInputFn(text);
						setDraftFn({
							text,
							value: next,
						});
						onChangeFn(next);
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
						const increment = step * (event.shiftKey ? 15 : 1);
						stepFn(
							event.currentTarget.value,
							increment * (event.key === "ArrowUp" ? 1 : -1),
						);
					}}
					onBlur={() => {
						if (Number.isFinite(value)) setDraftFn(undefined);
						onBlurFn?.();
					}}
				/>
				{clearLabel === undefined ? null : (
					<StudioClearButton
						data-action={`clear ${label.toLowerCase()}`}
						title={clearLabel}
						disabled={disabled || text === ""}
						onClick={(event) => {
							event.preventDefault();
							setDraftFn({
								text: "",
								value: Number.NaN,
							});
							onChangeFn(Number.NaN);
						}}
					/>
				)}
			</div>
		</StudioValueField>
	);
};
