import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export type LocalServices =
	| LocalBackend
	| StudioMcpBackend
	| ProjectBackend
	| GraphicsPreferences
	| SoundPreferences
	| CursorSizePreferences
	| DiagnosticDelivery;
