import { TransportProbe } from "../constant/TransportProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** A completed advance contributes one loop exit and one entry per actual Tick. */
export const transportPathsFn = (
	checked: number,
	native:
		| {
				readonly loop: Branch;
				readonly inventory: Branch;
				readonly previous: Branch;
		  }
		| undefined,
) => [
	{
		path: "One simulation.advance executes both Ticks and commits once",
		checks: checked * (TransportProbe.steps - 1),
		hits: native && native.loop.trueHits - native.loop.falseHits,
	},
	{
		path: "Self enters the exact contact target's newly initialized Inventory",
		checks: checked,
		hits: native?.inventory.trueHits,
	},
	{
		path: "The same Self leaves its cargo and moves to the previous Space",
		checks: checked,
		hits: native?.previous.trueHits,
	},
];
