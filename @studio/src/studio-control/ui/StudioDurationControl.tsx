import { useState } from "react";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { useStudioTimeWheel } from "~studio/studio-control/ui/useStudioTimeWheel";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";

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

const readRangeErrorFn = (value: number, min?: number, max?: number) => {
	if (min !== undefined && value < min) return `Enter at least ${formatDurationInputFn(min)}.`;
	if (max !== undefined && value > max) return `Enter at most ${formatDurationInputFn(max)}.`;
	return undefined;
};

/**
 * Only draft text is local; authored values remain whole milliseconds, including invalid NaN drafts.
 * Arrow and wheel steps stay within the field's schema bounds.
 */
export const StudioDurationControl = ({
	description,
	error,
	field,
	label,
	name,
	onChangeFn,
	step = 1000,
	value,
}: Omit<StudioValueControlProps.Named, "required"> & {
	readonly step?: number;
	readonly value: number;
	readonly onChangeFn: (milliseconds: number) => void;
}) => {
	const meta = field === undefined ? undefined : readFieldMetaFn(field);
	const min = meta?.min;
	const max = meta?.max;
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
	const rangeError = readRangeErrorFn(value, min, max);
	const inputError = syntaxError ?? rangeError ?? error;
	const stepFn = (text: string, milliseconds: number) => {
		const current = readDurationInputFn(text);
		if (Number.isNaN(current)) return false;
		const next = Math.min(
			max ?? Number.POSITIVE_INFINITY,
			Math.max(min ?? Number.NEGATIVE_INFINITY, current + milliseconds),
		);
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
			description={description ?? meta?.description}
			error={inputError}
			label={label}
			required
		>
			<input
				ref={inputRefFn}
				type="text"
				name={name}
				value={text}
				placeholder="mm:ss"
				title="Minutes:seconds, or seconds without a colon. Fractions of a second are supported."
				autoComplete="off"
				spellCheck={false}
				className={`${StudioInputClassName} min-w-0 tabular-nums`}
				{...readDataUiFn({
					dataUi: "StudioDurationControlInput",
					state: {
						invalid: inputError !== undefined,
					},
				})}
				onChange={(event) => {
					const text = event.currentTarget.value;
					const next = readDurationInputFn(text);
					setDraftFn({
						text,
						value: next,
					});
					onChangeFn(next);
				}}
				onKeyDown={(event) => {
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
				}}
			/>
		</StudioValueField>
	);
};
