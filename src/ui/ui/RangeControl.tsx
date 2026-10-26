import type { MouseEvent, ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

interface RangeControlProps {
	readonly "data-action": string;
	readonly dataUi: string;
	readonly dataUiLabel?: string;
	readonly disabled?: boolean;
	readonly label: ReactNode;
	readonly min: number;
	readonly max: number;
	readonly value: number;
	readonly output?: ReactNode;
	readonly onChangeFn: (value: number) => void;
}

/** Pointer position selects a bounded value; delayed acknowledgement never resets a native thumb. */
export const RangeControl = ({
	"data-action": action,
	dataUi,
	dataUiLabel,
	disabled,
	label,
	min,
	max,
	value,
	output = value,
	onChangeFn,
}: RangeControlProps) => {
	const updateValueFn = (event: MouseEvent<HTMLButtonElement>) => {
		if (event.button !== 0 && event.type === "mousedown") return;
		const bounds = event.currentTarget.getBoundingClientRect();
		if (bounds.width <= 0) return;
		const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
		onChangeFn(Math.round(min + fraction * (max - min)));
	};
	return (
		<button
			data-action={action}
			type="button"
			disabled={disabled}
			className="ak-list-row ak-list-row-interactive relative grid h-9 w-full cursor-pointer grid-cols-[minmax(0,1fr)_3rem] items-center overflow-hidden px-3 text-left"
			onMouseDown={updateValueFn}
			onMouseMove={(event) => {
				if ((event.buttons & 1) === 1) updateValueFn(event);
			}}
			{...readDataUiFn({
				dataUi,
				state: {
					label: dataUiLabel,
					value,
				},
			})}
		>
			<span
				className="pointer-events-none absolute inset-y-0 left-0 z-0 bg-[var(--ak-list-row-active-progress-surface)]"
				style={{
					width: `${Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))}%`,
				}}
			/>
			<span className="relative z-10 text-sm font-medium text-foreground">{label}</span>
			<output className="relative z-10 text-right text-sm tabular-nums text-muted">
				{output}
			</output>
		</button>
	);
};
