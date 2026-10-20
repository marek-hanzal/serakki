import { useLayoutEffect, useState } from "react";

import { ActionLoadingMinimumDurationMs } from "~/launcher/constant/ActionLoadingMinimumDurationMs";

const initialProgress = 12;
const pendingStages = [
	{
		at: 0.08,
		progress: 28,
	},
	{
		at: 0.2,
		progress: 46,
	},
	{
		at: 0.38,
		progress: 64,
	},
	{
		at: 0.6,
		progress: 78,
	},
	{
		at: 0.82,
		progress: 87,
	},
	{
		at: 0.94,
		progress: 94,
	},
] as const;

export namespace useActionLoadingProgress {
	export interface Props {
		readonly completed?: boolean;
		readonly durationMs?: number;
	}
}

/** Owns only the mounted waiting curve; the action's completion remains an input. */
export const useActionLoadingProgress = ({
	completed = false,
	durationMs = ActionLoadingMinimumDurationMs,
}: useActionLoadingProgress.Props) => {
	const [progress, setProgressFn] = useState(initialProgress);

	useLayoutEffect(() => {
		if (completed) return;
		// Retire the previous curve and reset its visual value before a replacement can paint.
		setProgressFn(initialProgress);
		const timers = pendingStages.map((stage) =>
			window.setTimeout(() => setProgressFn(stage.progress), durationMs * stage.at),
		);
		return () => {
			for (const timer of timers) window.clearTimeout(timer);
		};
	}, [
		completed,
		durationMs,
	]);

	return completed ? 100 : progress;
};
