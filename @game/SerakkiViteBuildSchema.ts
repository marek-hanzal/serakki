import { z } from "zod";
import { SerakkiBuildSchema } from "./src/application-build/schema/SerakkiBuildSchema.ts";

/** Renderer and Electron compile the same validated edition into their bundles. */
export const SerakkiViteBuildSchema = z
	.preprocess(
		(mode) => (mode === "production" || mode === "development" ? "game" : mode),
		SerakkiBuildSchema.shape.mode,
	)
	.transform((mode) => ({
		__SERAKKI_BUILD__: JSON.stringify({ mode } satisfies SerakkiBuildSchema.Type),
	}));
