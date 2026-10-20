import { Context } from "effect";
import type { EditorUnsavedChangesService } from "~/authoring-session/type/EditorUnsavedChangesService";

export class EditorUnsavedChanges extends Context.Service<
	EditorUnsavedChanges,
	EditorUnsavedChangesService
>()("EditorUnsavedChanges") {}
