import { type ProductStageSchema } from "~/stripe/schema/ProductStageSchema";
import { configuredOfferDefinitions } from "~/stripe/config/configuredOfferDefinitions";
/** Release presentation remains available before an active Product has any configured Prices. */
export const readConfiguredProductStageFn = (
	license: string,
): ProductStageSchema.Type | undefined => {
	const product = Object.hasOwn(configuredOfferDefinitions, license)
		? configuredOfferDefinitions[license]
		: undefined;
	return product?.active ? product.stage : undefined;
};
