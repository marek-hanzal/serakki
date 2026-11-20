import { useRef, type MouseEvent, type ReactNode } from "react";
import { ArrowLeftToLine, ArrowRightToLine } from "lucide-react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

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

/** End zones select exact bounds; the track between them selects a continuous bounded value. */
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
	const trackRef = useRef<HTMLSpanElement>(null);
	const updateValueFn = (event: MouseEvent<HTMLButtonElement>) => {
		if (event.button !== 0 && event.type === "mousedown") return;
		const bounds = trackRef.current?.getBoundingClientRect();
		if (bounds === undefined || bounds.width <= 0) return;
		const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
		onChangeFn(Math.round(min + fraction * (max - min)));
	};
	return (
		<button
			data-action={action}
			type="button"
			disabled={disabled}
			className="group/range relative isolate grid h-10 w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)_4rem_2rem] items-center overflow-hidden rounded-xl border border-control-border bg-surface-raised text-left transition-colors enabled:hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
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
				ref={trackRef}
				className="pointer-events-none absolute inset-x-8 inset-y-0 z-0"
				data-ui="RangeControlTrack"
			>
				<span
					className="absolute inset-y-0 left-0 bg-secondary-selected"
					style={{
						width: `${Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))}%`,
					}}
				/>
			</span>
			<span
				className="relative z-10 grid self-stretch place-items-center border-r border-control-border bg-canvas/25 text-muted transition-colors group-enabled/range:hover:bg-accent/15 group-enabled/range:hover:text-accent"
				data-ui="RangeMinimumZone"
			>
				<ArrowLeftToLine className="size-4" />
			</span>
			<span className="relative z-10 min-w-0 truncate px-3 text-sm font-medium text-foreground">
				{label}
			</span>
			<output className="relative z-10 pr-3 text-right text-sm font-semibold tabular-nums text-secondary-foreground">
				{output}
			</output>
			<span
				className="relative z-10 grid self-stretch place-items-center border-l border-control-border bg-canvas/25 text-muted transition-colors group-enabled/range:hover:bg-accent/15 group-enabled/range:hover:text-accent"
				data-ui="RangeMaximumZone"
			>
				<ArrowRightToLine className="size-4" />
			</span>
		</button>
	);
};
