import { Context } from "effect";
import type { StudioUnsavedChangesService } from "~/authoring-session/type/StudioUnsavedChangesService";

export class StudioUnsavedChanges extends Context.Service<
	StudioUnsavedChanges,
	StudioUnsavedChangesService
>()("StudioUnsavedChanges") {}
