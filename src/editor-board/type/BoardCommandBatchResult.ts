import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";

/** Ordered Board command log plus screenshots captured from the visible Editor scene. */
export interface BoardCommandBatchResult {
	readonly status: "success" | "failed";
	readonly steps: ReadonlyArray<{
		readonly id: string;
		readonly type: BoardCommandSchema.Command["type"];
		readonly status: "success" | "failed" | "skipped";
		readonly error?: string;
	}>;
	readonly text: string;
	readonly screenshots: ReadonlyArray<{
		readonly id: string;
		readonly dataUrl: string;
	}>;
}
