import { z } from "zod";
import { MailCategorySchema } from "./MailCategorySchema";

export const MailSubscriptionChangeSchema = z.strictObject({
	category: MailCategorySchema.or(z.literal("all")),
	subscribed: z.boolean(),
});
export type MailSubscriptionChangeSchema = typeof MailSubscriptionChangeSchema;
export namespace MailSubscriptionChangeSchema {
	export type Type = z.infer<MailSubscriptionChangeSchema>;
}
