import { z } from "zod";

/** Local release policy; Stripe activity and purchased access are independent. */
export const ProductStageSchema = z.enum([
	"development",
	"early-access",
	"released",
]);

export type ProductStageSchema = typeof ProductStageSchema;
export namespace ProductStageSchema {
	export type Type = z.infer<ProductStageSchema>;
}
