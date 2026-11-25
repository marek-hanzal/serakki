type Branch = {
	readonly trueHits: number;
};

/** Requires two promotions. A longer Churn world can have additional distant timers. */
export const deadlinePathsFn = (
	checked: number,
	native:
		| {
				readonly expansion: Branch;
				readonly candidate: Branch;
		  }
		| undefined,
) => [
	{
		path: "Both timing wheels visit the far bucket at the verified deadline",
		checks: 2 * checked,
		hits: native?.expansion.trueHits,
		atLeast: true,
	},
	{
		path: "The distant Job and Interval mature together with the Job effect first",
		checks: 2 * checked,
		hits: native?.candidate.trueHits,
		atLeast: true,
	},
];
