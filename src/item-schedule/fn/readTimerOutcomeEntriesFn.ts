import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

type Direct = {
	readonly type: DirectOutcomePlanSchema.Type["type"];
};
type Action = {
	readonly uid: string;
	readonly type?: DirectOutcomePlanSchema.Type["type"];
};
const isDirectFn = <Timer extends Action>(timer: Timer): timer is Extract<Timer, Direct> =>
	timer.type !== undefined;

/** Direct plans belong to their exact Interval; paths never traverse a Line. */
export const readTimerOutcomeEntriesFn = <Timer extends Action>({
	interval,
}: {
	readonly interval?: readonly Timer[];
}) =>
	(interval ?? []).flatMap((timer, index) =>
		isDirectFn(timer)
			? [
					{
						kind: "interval" as const,
						uid: timer.uid,
						index,
						outcome: timer,
						path: [
							"interval",
							index,
						] satisfies Array<string | number>,
					},
				]
			: [],
	);
