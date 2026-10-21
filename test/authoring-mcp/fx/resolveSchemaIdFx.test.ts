import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";

it("reads registry identity at execution and retains a missing identity as a defect", () => {
	const schema = z.string();
	const resolveFx = resolveSchemaIdFx(schema);
	try {
		z.globalRegistry.add(schema, {
			id: "mcp-schema-helpers.deferred",
		});
		expect(Effect.runSync(resolveFx)).toBe("mcp-schema-helpers.deferred");
		z.globalRegistry.remove(schema);
		const exit = Effect.runSyncExit(resolveFx);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(Cause.hasFails(exit.cause)).toBe(false);
			expect(exit.cause.reasons.find(Cause.isDieReason)?.defect).toEqual(
				new Error("MCP schema must define meta.id."),
			);
		}
	} finally {
		z.globalRegistry.remove(schema);
	}
});
