import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";

it("bounds decoded elements and container depth before canonical validation", async () => {
	const validateFn = vi.fn(() => true);
	const schema = z.unknown().refine(validateFn);
	for (const input of [
		JSON.stringify(Array(McpInputLimits.serializedElements + 1).fill(null)),
		`${"[".repeat(McpInputLimits.serializedDepth + 1)}0${"]".repeat(McpInputLimits.serializedDepth + 1)}`,
	]) {
		await expect(Effect.runPromise(parseToolInputJsonFx(input, schema))).rejects.toThrow(
			"Tool input exceeds the maximum",
		);
		expect(validateFn).not.toHaveBeenCalled();
	}
	await expect(
		Effect.runPromise(
			parseToolInputJsonFx(
				JSON.stringify(Array(McpInputLimits.serializedElements).fill(null)),
				schema,
			),
		),
	).resolves.toHaveLength(McpInputLimits.serializedElements);
	await expect(
		Effect.runPromise(
			parseToolInputJsonFx(
				`${"[".repeat(McpInputLimits.serializedDepth)}0${"]".repeat(McpInputLimits.serializedDepth)}`,
				schema,
			),
		),
	).resolves.toBeDefined();
	// Positive controls prove the guard is ahead of an active canonical parser.
	expect(validateFn).toHaveBeenCalledTimes(2);
});
