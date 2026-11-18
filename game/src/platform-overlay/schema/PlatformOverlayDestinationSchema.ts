import { z } from "zod";

export const PlatformOverlayDestinationSchema = z.enum([
	"friends",
	"store",
	"community",
]);
export type PlatformOverlayDestinationSchema = typeof PlatformOverlayDestinationSchema;
export namespace PlatformOverlayDestinationSchema {
	export type Type = z.infer<PlatformOverlayDestinationSchema>;
}
