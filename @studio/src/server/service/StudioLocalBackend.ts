import { Context } from "effect";
import type { LocalBackend } from "~/server/service/LocalBackend";
import type { StudioLocalBackendBrand } from "~studio/server/constant/StudioLocalBackendBrand";
import type { StudioDiagnosticLog } from "~studio/diagnostics/service/StudioDiagnosticLog";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import type { createPreferencesFx } from "~studio/settings/fx/createPreferencesFx";
import { type StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { type ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import type { createStudioCommandBridgeFx } from "~studio/studio-command/fx/createStudioCommandBridgeFx";

/** Studio's authoring capabilities on top of Game's desktop backend. */
export interface StudioLocalBackend extends LocalBackend<StudioEventSchema.Type> {
	readonly [StudioLocalBackendBrand]: true;
	readonly projectBackend: ProjectBackend;
	readonly mcpBackend: StudioMcpBackend;
	readonly commandBridge: createStudioCommandBridgeFx.Output;
	readonly diagnostics: Pick<StudioDiagnosticLog, "writeFx" | "writeApplicationFx">;
	readonly preferences: createPreferencesFx.Output;
}

export const StudioLocalBackend = Context.Service<StudioLocalBackend>("StudioLocalBackend");
