import { GraphicsPreferences } from "~studio/settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~studio/settings/service/CursorSizePreferences";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { SoundPreferences } from "~studio/settings/service/SoundPreferences";

export type LocalServices =
	| StudioLocalBackend
	| StudioMcpBackend
	| ProjectBackend
	| GraphicsPreferences
	| SoundPreferences
	| CursorSizePreferences;
