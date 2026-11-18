import { z } from "zod";

export const ItemConnectionFilterSchema = z.enum([
	"all",
	"applies-to",
	"receives-from",
	"required-by",
	"inputs",
	"produces",
	"produced-by",
	"references",
	"referenced-by",
]);
export type ItemConnectionFilterSchema = typeof ItemConnectionFilterSchema;
export namespace ItemConnectionFilterSchema {
	export type Type = z.infer<ItemConnectionFilterSchema>;
}
