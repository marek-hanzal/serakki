import { z } from "zod";

/** Each phase can time out, with a separate deadline for individually measured Ticks. */
export const RequestSchema = z.enum([
	"start",
	"start-return",
	"settle-start",
	"route",
	"settle-route",
	"deadline",
	"before-deadline",
	"check-deadline",
	"settle-deadline",
	"transport",
	"advance",
	"settle-transport",
	"seed",
	"open",
	"tick",
	"observe",
	"forge",
	"refine",
	"recycle",
	"arm",
	"unblock",
	"restore",
	"retry",
	"retire",
]);

export type RequestSchema = typeof RequestSchema;
export namespace RequestSchema {
	export type Type = z.infer<RequestSchema>;
}
