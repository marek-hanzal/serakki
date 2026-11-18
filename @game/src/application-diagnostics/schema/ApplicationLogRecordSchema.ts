import { z } from "zod";
import { APPLICATION_LOG_BODY_MAX_LENGTH } from "~/application-diagnostics/constant/APPLICATION_LOG_BODY_MAX_LENGTH";

export const ApplicationLogRecordSchema = z
	.object({
		level: z.enum([
			"debug",
			"info",
			"warning",
			"error",
			"fatal",
		]),
		message: z
			.string()
			.min(1)
			.max(160)
			.refine((message) => !/[\r\n]/u.test(message), {
				message: "Application log messages must fit on one line.",
			}),
		body: z.string().max(APPLICATION_LOG_BODY_MAX_LENGTH),
	})
	.strict();

export type ApplicationLogRecordSchema = typeof ApplicationLogRecordSchema;

export namespace ApplicationLogRecordSchema {
	export type Type = z.infer<ApplicationLogRecordSchema>;
}
