import { z } from "zod";

export const StudioMcpCommandSchema = z.enum([
	"start-local",
	"stop-local",
]);

export type StudioMcpCommandSchema = typeof StudioMcpCommandSchema;

export namespace StudioMcpCommandSchema {
	export type Type = z.infer<StudioMcpCommandSchema>;
}
