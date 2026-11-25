import type { ReplySchema } from "../../worker/schema/ReplySchema";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Compares opening checkpoints with native Job, contact and Interval decisions during the Tick. */
export const stepPathsFn = (
	counts: ReplySchema.Type["counts"] | undefined,
	native:
		| {
				readonly runWhile: {
					readonly runnable: Branch;
					readonly ready: Branch;
				};
				readonly order: {
					readonly self: Branch;
					readonly accepted: Branch;
					readonly candidate: Branch;
					readonly busy: Branch;
					readonly shortage: Branch;
				};
				readonly receive: {
					readonly applyOwner: Branch;
					readonly missingSubject: Branch;
					readonly refused: Branch;
				};
				readonly interval: {
					readonly settled: Branch;
					readonly retiredOwner: Branch;
					readonly retiredBeforePulse: Branch;
				};
				readonly restore: {
					readonly validated: Branch;
					readonly atmospheres: Branch;
				};
				readonly action: {
					readonly started: Branch;
				};
				readonly allocation: {
					readonly shortage: Branch;
				};
		  }
		| undefined,
	restoreAtCycle: number | undefined,
) => {
	const runWhile = counts?.runWhileCycles ?? 0;
	const order = counts?.orderCycles ?? 0;
	const receive = counts?.receiveCycles ?? 0;
	const interval = counts?.intervalCycles ?? 0;
	const transport = counts?.transportChecks ?? 0;
	const restores =
		restoreAtCycle !== undefined &&
		counts &&
		counts.cycles >= restoreAtCycle &&
		counts.restores === 1
			? 1
			: 0;
	const otherApplyContacts =
		(counts?.merges ?? 0) +
		(counts?.pinnedContacts ?? 0) +
		(counts?.resetContacts ?? 0) +
		transport;
	return [
		{
			path: "Run while samples the tool in reach",
			checks: 2 * runWhile,
			hits: native?.runWhile.runnable.trueHits,
		},
		{
			path: "Run while pauses the paid Job",
			checks: runWhile,
			hits: native?.runWhile.runnable.falseHits,
		},
		{
			path: "Run while credits a Tick without completing",
			checks: runWhile,
			hits: native?.runWhile.ready.falseHits,
		},
		{
			path: "Run while credits the final Tick after return",
			checks: runWhile,
			hits: native?.runWhile.ready.trueHits,
		},
		{
			path: "Order starts a candidate provisionally and both on retry",
			checks: 3 * order,
			hits: native?.order.accepted.trueHits,
		},
		{
			path: "Order rejects a candidate's start",
			checks: 3 * order,
			hits: native?.order.accepted.falseHits,
		},
		{
			path: "Order exhausts the candidates and blocks the dispatch",
			checks: order,
			hits: native?.order.candidate.falseHits,
		},
		{
			path: "Order skips an owner made busy by the first Order",
			checks: 2 * order,
			hits: native && native.order.busy.trueHits - native.action.started.falseHits,
		},
		{
			path: "Order sees the first payment's material shortage",
			checks: order,
			hits: native && native.order.shortage.trueHits - native.allocation.shortage.trueHits,
		},
		{
			path: "Move selects the receiver as the contact rule owner",
			checks: 2 * receive,
			hits: native?.receive.applyOwner.falseHits,
		},
		{
			path: "Receive orders its own Recipe",
			checks: 2 * receive,
			hits: native && native.order.self.trueHits - transport,
		},
		{
			path: "Receive finds its incoming subject retired by payment",
			checks: receive,
			hits: native?.receive.missingSubject.trueHits,
		},
		{
			path: "Blocked Receive refuses the paid Move",
			checks: receive,
			hits: native?.receive.refused.trueHits,
		},
		{
			path: "Both kiln pulses run Apply before attempting placement",
			checks: 2 * interval,
			hits: native && native.receive.applyOwner.trueHits - otherApplyContacts,
		},
		{
			path: "Refused placement rolls back the kiln Interval attempt",
			checks: interval,
			hits: native?.interval.settled.falseHits,
		},
		{
			path: "Interval skips a later pulse of the replaced owner",
			checks: interval,
			hits: native?.interval.retiredBeforePulse.trueHits,
		},
		{
			path: "Interval skips a retired neighbor before its turn",
			checks: interval,
			hits: native?.interval.retiredOwner.trueHits,
		},
		...(restoreAtCycle !== undefined
			? [
					{
						path: "Restore validates the blocked checkpoint",
						checks: restores,
						hits: native?.restore.validated.trueHits,
					},
					{
						path: "Restore hydrates an active Atmosphere transition",
						checks: restores,
						hits: native?.restore.atmospheres.trueHits,
					},
				]
			: []),
	];
};
