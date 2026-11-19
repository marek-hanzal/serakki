import { Context } from "effect";
import type { StudioUnsavedChangesService } from "~studio/authoring-session/type/StudioUnsavedChangesService";

export class StudioUnsavedChanges extends Context.Service<
	StudioUnsavedChanges,
	StudioUnsavedChangesService
>()("StudioUnsavedChanges") {}
