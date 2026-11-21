import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { SoundPreferences } from "~studio/application-settings/service/SoundPreferences";

export type LocalServices =
	| LocalBackend
	| StudioMcpBackend
	| ProjectBackend
	| GraphicsPreferences
	| SoundPreferences
	| CursorSizePreferences;
