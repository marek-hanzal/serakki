import { z } from "zod";

/** A Tick request has its own deadline. Restore and observation use the operation deadline. */
export const RequestSchema = z.enum([
	"start",
	"prepare",
	"tick",
	"restore",
	"unblock",
	"retry",
	"finish-jobs",
	"finish-cycle",
]);

export type RequestSchema = typeof RequestSchema;
export namespace RequestSchema {
	export type Type = z.infer<RequestSchema>;
}
