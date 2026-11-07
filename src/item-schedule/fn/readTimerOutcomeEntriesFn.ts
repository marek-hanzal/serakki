/** Every Interval directly owns its plan; source paths never traverse a Line. */
export const readTimerOutcomeEntriesFn = <
	Timer extends {
		readonly uid: string;
	},
>({
	interval,
}: {
	readonly interval?: readonly Timer[];
}) =>
	(interval ?? []).map((timer, index) => ({
		kind: "interval" as const,
		uid: timer.uid,
		index,
		outcome: timer,
		path: [
			"interval",
			index,
		] satisfies Array<string | number>,
	}));
