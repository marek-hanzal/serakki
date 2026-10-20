import { type EditorCliImportSchema } from "~/resource-authoring/schema/EditorCliImportSchema";
import { type EditorCliImportResultSchema } from "~/resource-authoring/schema/EditorCliImportResultSchema";
export interface LocalServerAdmission {
	readonly token: string;
	readonly importFn:
		| ((input: EditorCliImportSchema.Type) => Promise<EditorCliImportResultSchema.Type>)
		| undefined;
}
