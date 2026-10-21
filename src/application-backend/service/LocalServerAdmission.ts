import { type StudioCliImportSchema } from "~/resource-authoring/schema/StudioCliImportSchema";
import { type StudioCliImportResultSchema } from "~/resource-authoring/schema/StudioCliImportResultSchema";
export interface LocalServerAdmission {
	readonly token: string;
	readonly importFn:
		| ((input: StudioCliImportSchema.Type) => Promise<StudioCliImportResultSchema.Type>)
		| undefined;
}
