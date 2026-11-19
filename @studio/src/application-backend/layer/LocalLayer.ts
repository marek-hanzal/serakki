import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { Context, Layer } from "effect";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export const LocalLayer = (backend: LocalBackend) =>
	Layer.succeedContext(
		Context.make(LocalBackend, backend).pipe(
			Context.add(ProjectBackend, backend.projectBackend),
			Context.add(StudioMcpBackend, backend.mcpBackend),
			Context.add(AppearancePreferences, backend.preferences.appearancePreferences),

			Context.add(GraphicsPreferences, backend.preferences.graphicsPreferences),
			Context.add(SoundPreferences, backend.preferences.soundPreferences),

			Context.add(CursorSizePreferences, backend.preferences.cursorSizePreferences),
			Context.add(DiagnosticDelivery, backend.diagnosticDelivery),
		),
	);
