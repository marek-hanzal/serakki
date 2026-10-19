import type { ProductStageSchema } from "../schema/ProductStageSchema";

/** Admits only new checkouts; existing purchases and native Stripe state are unaffected. */
export const canCheckoutFn = (stage: ProductStageSchema.Type): boolean => stage !== "development";
