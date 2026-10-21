import { z } from "zod";

export const MailCategorySchema = z.enum([
	"release",
	"paid-dlc",
	"free-dlc",
]);
export type MailCategorySchema = typeof MailCategorySchema;
export namespace MailCategorySchema {
	export type Type = z.infer<MailCategorySchema>;
}
