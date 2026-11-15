import { describe, expect, it } from "vitest";

import {
	ChainTestUids as U,
	runChain,
} from "~test/game-tick/support/intervalProducerChainTestRuntime";

describe("interval producer chain", () => {
	it("finishes the chain in an off-screen board space without presentation settlement", () => {
		const result = runChain(U.remote);

		expect(result.settledSteps).toBeLessThan(100);
		expect(result.completed.jobs).toEqual([]);
		expect(result.completed.items.filter((item) => item.item.uid === U.final).length).toBe(1);
	});
});
