/** Projects the canonical schedule phase without a separate countdown clock. */
export const ItemClockProgress = ({
	className,
	remainingMs,
	durationMs,
}: {
	readonly className: string;
	readonly remainingMs: number;
	readonly durationMs: number;
}) => {
	const progress = Math.max(0, Math.min(1, 1 - remainingMs / durationMs));
	return (
		<svg
			data-ui="ItemClockProgress"
			className={`pointer-events-none rounded-full bg-overlay/70 text-overlay-foreground ${className}`}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.6}
		>
			<circle
				cx={12}
				cy={12}
				r={9}
				opacity={0.2}
			/>
			<circle
				cx={12}
				cy={12}
				r={9}
				pathLength={100}
				strokeDasharray={100}
				strokeDashoffset={(1 - progress) * 100}
				transform="rotate(-90 12 12)"
				className="transition-[stroke-dashoffset] duration-100 ease-linear"
			/>
			<path
				d="M12 7.5 V12 l3.15 1.8"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
};
