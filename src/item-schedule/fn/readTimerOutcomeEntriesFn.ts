import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";

type Direct = {
	readonly type: DirectOutcomePlanSchema.Type["type"];
};
type Action =
	| Direct
	| {
			readonly type?: never;
	  };

const isDirectFn = <Timer extends Action>(
	timer: Timer | undefined,
): timer is Extract<Timer, Direct> => timer?.type !== undefined;

/** Direct plans belong to the timer itself. Their paths never traverse a Line. */
export const readTimerOutcomeEntriesFn = <Interval extends Action, Lifetime extends Action>({
	interval,
	lifetime,
}: {
	readonly interval?: Interval;
	readonly lifetime?: Lifetime;
}) => [
	...(isDirectFn(interval)
		? [
				{
					kind: "interval" as const,
					outcome: interval,
				},
			]
		: []),
	...(isDirectFn(lifetime)
		? [
				{
					kind: "lifetime" as const,
					outcome: lifetime,
				},
			]
		: []),
];
