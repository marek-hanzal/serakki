import { Effect } from "effect";
import { expect, it } from "vitest";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createRoutingFixtureFx } from "./MoveRouting.test/fixture";

const seed = [
	1,
	2,
	3,
	4,
] as const;
const wander = [
	27274249,
	25704967,
	31982592,
	12605441,
] as const;
// `x` marks the expected step; the pinned stream words count the draws.
it.each([
	{
		name: "draws once among eight neighbors",
		map: [
			".....",
			".....",
			".x0..",
			".....",
			".....",
		],
		random: wander,
		after: [
			15224335,
			29364750,
			272377353,
			1125134346,
		],
	},
	{
		name: "selects the row-major neighbor at the drawn index",
		map: [
			".....",
			".x...",
			"..0..",
			".....",
			".....",
		],
		random: seed,
		after: [
			7,
			0,
			1026,
			12288,
		],
	},
	{
		name: "takes a sole legal step without drawing",
		map: [
			"0x",
		],
		random: wander,
		after: wander,
	},
] as const)("untargeted Move $name", async ({ map, random, after }) => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* createRoutingFixtureFx(
						{
							map,
							items: [
								U.source,
							],
							outcome: [
								{
									type: "move",
								},
							],
						},
						[
							...random,
						],
					),
					[wanderer] = f.ids;
				f.stepFn();
				expect(f.locationFn(wanderer)).toEqual(f.markFn("x"));
				expect(f.readCheckpointFn().random).toEqual(after);
			}),
		),
	);
});
