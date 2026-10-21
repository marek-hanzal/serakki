import { z } from "zod";

export const StudioMcpPortSchema = z.number().int().min(1).max(65_535);
export type StudioMcpPortSchema = typeof StudioMcpPortSchema;

export namespace StudioMcpPortSchema {
	export type Type = z.infer<StudioMcpPortSchema>;
}
