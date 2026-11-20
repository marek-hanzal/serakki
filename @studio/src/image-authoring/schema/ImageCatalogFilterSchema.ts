import { z } from "zod";

/** Selects general Images by saved Project usage. */
export const ImageCatalogFilterSchema = z.enum([
	"all",
	"unused",
]);

export type ImageCatalogFilterSchema = typeof ImageCatalogFilterSchema;

export namespace ImageCatalogFilterSchema {
	export type Type = z.infer<ImageCatalogFilterSchema>;
}
