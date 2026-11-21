import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import { Context, Layer } from "effect";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { SoundPreferences } from "~studio/application-settings/service/SoundPreferences";

export const LocalLayer = (backend: LocalBackend) =>
	Layer.succeedContext(
		Context.make(LocalBackend, backend).pipe(
			Context.add(ProjectBackend, backend.projectBackend),
			Context.add(StudioMcpBackend, backend.mcpBackend),

			Context.add(GraphicsPreferences, backend.preferences.graphicsPreferences),
			Context.add(SoundPreferences, backend.preferences.soundPreferences),

			Context.add(CursorSizePreferences, backend.preferences.cursorSizePreferences),
		),
	);
