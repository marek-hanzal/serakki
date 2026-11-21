import { GraphicsPreferences } from "~studio/settings/service/GraphicsPreferences";
import { CursorSizePreferences } from "~studio/settings/service/CursorSizePreferences";
import { Context, Layer } from "effect";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { SoundPreferences } from "~studio/settings/service/SoundPreferences";

export const LocalLayer = (backend: StudioLocalBackend) =>
	Layer.succeedContext(
		Context.make(StudioLocalBackend, backend).pipe(
			Context.add(ProjectBackend, backend.projectBackend),
			Context.add(StudioMcpBackend, backend.mcpBackend),

			Context.add(GraphicsPreferences, backend.preferences.graphicsPreferences),
			Context.add(SoundPreferences, backend.preferences.soundPreferences),

			Context.add(CursorSizePreferences, backend.preferences.cursorSizePreferences),
		),
	);
