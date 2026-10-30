import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import { runChain } from "~test/game-tick/support/queuedProducerChainTestRuntime";

describe("queued producer chain", () => {
	it("finishes the chain in an off-screen board space without presentation settlement", () => {
		const result = runChain(
			[
				"C",
				"B",
				"A",
			],
			readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		);

		expect(result.settledSteps).toBeLessThan(100);
		expect(result.completed.jobs).toEqual([]);
		expect(result.completed.jobQueue).toEqual([]);
		expect(result.completed.items.some((item) => item.location.scope === "delivery")).toBe(
			false,
		);
		expect(result.completed.items.filter((item) => item.item.uid === "final").length).toBe(1);
	});
});
