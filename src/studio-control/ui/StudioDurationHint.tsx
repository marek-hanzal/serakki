const formatSecondsPartFn = (seconds: number) =>
	seconds.toLocaleString("en-US", {
		maximumFractionDigits: 3,
		useGrouping: false,
	});

/** Formats finite seconds using the Studio's compact duration grammar. */
const formatStudioDurationFn = (seconds: number) => {
	if (!Number.isFinite(seconds)) return undefined;

	const sign = seconds < 0 ? "-" : "";
	let remainingSeconds = Math.abs(seconds);
	const days = Math.floor(remainingSeconds / 86_400);
	remainingSeconds -= days * 86_400;
	const hours = Math.floor(remainingSeconds / 3_600);
	remainingSeconds -= hours * 3_600;
	const minutes = Math.floor(remainingSeconds / 60);
	remainingSeconds -= minutes * 60;

	const parts = [
		days === 0 ? undefined : `${days}d`,
		hours === 0 ? undefined : `${hours}h`,
		minutes === 0 ? undefined : `${minutes}m`,
		remainingSeconds === 0 && (days !== 0 || hours !== 0 || minutes !== 0)
			? undefined
			: `${formatSecondsPartFn(remainingSeconds)}s`,
	].filter((part): part is string => part !== undefined);

	return `${sign}${parts.join(" ")}`;
};

export const StudioDurationHint = ({ seconds }: { readonly seconds?: number }) => {
	const duration = seconds === undefined ? "(empty)" : formatStudioDurationFn(seconds);
	if (duration === undefined) return null;
	return (
		<span
			className="text-xs tabular-nums text-muted"
			data-ui="StudioDurationHint"
		>
			{duration}
		</span>
	);
};
