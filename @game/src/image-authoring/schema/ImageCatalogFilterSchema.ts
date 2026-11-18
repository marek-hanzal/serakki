import { z } from "zod";

/** Selects general Images by saved Project usage or linked authoring Notes. */
export const ImageCatalogFilterSchema = z.enum([
	"all",
	"unused",
	"with-note",
]);

export type ImageCatalogFilterSchema = typeof ImageCatalogFilterSchema;

export namespace ImageCatalogFilterSchema {
	export type Type = z.infer<ImageCatalogFilterSchema>;
}
