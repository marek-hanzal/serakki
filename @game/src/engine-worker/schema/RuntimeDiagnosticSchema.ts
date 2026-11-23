import { z } from "zod";
import { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";

/** The `state.inspect` reply: the live World, one Item's ownership closure, or a missing subject. */
export const RuntimeDiagnosticSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("world"),
		value: RuntimeSnapshotSchema.options[0],
	}),
	z.strictObject({
		kind: z.literal("item"),
		value: RuntimeSnapshotSchema.options[1],
	}),
	z.strictObject({
		kind: z.literal("not-found"),
	}),
]);
