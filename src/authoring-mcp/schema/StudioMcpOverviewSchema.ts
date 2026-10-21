import { z } from "zod";

import { StudioMcpPortSchema } from "./StudioMcpPortSchema";
import { StudioMcpStatusSchema } from "./StudioMcpStatusSchema";

export const StudioMcpOverviewSchema = z
	.object({
		port: StudioMcpPortSchema,
		local: StudioMcpStatusSchema,
	})
	.strict();

export type StudioMcpOverviewSchema = typeof StudioMcpOverviewSchema;

export namespace StudioMcpOverviewSchema {
	export type Type = z.infer<StudioMcpOverviewSchema>;
}
