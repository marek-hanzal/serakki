import { z } from "zod";

import { StudioMcpOverviewSchema } from "./StudioMcpOverviewSchema";

export const StudioMcpCommandResultSchema = z
	.object({
		overview: StudioMcpOverviewSchema,
	})
	.strict();

export type StudioMcpCommandResultSchema = typeof StudioMcpCommandResultSchema;

export namespace StudioMcpCommandResultSchema {
	export type Type = z.infer<StudioMcpCommandResultSchema>;
}
