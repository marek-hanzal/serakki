import { match } from "ts-pattern";
import type { ProductStageSchema } from "../schema/ProductStageSchema";

export const readProductStageLabelFn = (stage: ProductStageSchema.Type): string =>
	match(stage)
		.with("development", () => "Coming soon")
		.with("early-access", () => "Early Access")
		.with("released", () => "Released")
		.exhaustive();
