import { z } from "zod";

/** Player rendering choices, independent of authored lighting and gameplay. */
export const GraphicsSettingsSchema = z.strictObject({
	shadows: z.boolean(),
	advancedMaterials: z.boolean(),
});

export type GraphicsSettingsSchema = typeof GraphicsSettingsSchema;
export namespace GraphicsSettingsSchema {
	export type Type = z.infer<GraphicsSettingsSchema>;
}
