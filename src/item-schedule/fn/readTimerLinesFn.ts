/** Reads authored timer pools, including incomplete Studio Line drafts. */
export const readTimerLinesFn = <Line>(
	owner: {
		readonly interval?: {
			readonly lines: readonly Line[];
		};
		readonly lifetime?:
			| {
					readonly type?: never;
					readonly lines: readonly Line[];
			  }
			| {
					readonly type: "sequence";
			  };
	},
	kind: "interval" | "lifetime",
): readonly Line[] | undefined => {
	if (kind === "interval") return owner.interval?.lines;
	if (owner.lifetime?.type === "sequence") return undefined;
	return owner.lifetime?.lines;
};
