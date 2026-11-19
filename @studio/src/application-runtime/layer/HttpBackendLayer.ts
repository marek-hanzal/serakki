import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { createHttpGraphicsPreferencesFx } from "~studio/application-settings/fx/createHttpGraphicsPreferencesFx";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { createHttpCursorSizePreferencesFx } from "~studio/application-settings/fx/createHttpCursorSizePreferencesFx";
import { Effect, Layer } from "effect";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { createHttpProjectRepositoryFx } from "~studio/project-authoring/fx/createHttpProjectRepositoryFx";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createHttpStudioProjectHostFx } from "~studio/project-authoring/fx/createHttpStudioProjectHostFx";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { createHttpStudioProjectDirectoriesFx } from "~studio/project-authoring/fx/createHttpStudioProjectDirectoriesFx";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { createHttpStudioBuildRepositoryFx } from "~studio/studio-build/fx/createHttpStudioBuildRepositoryFx";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { createHttpStudioResourceFilesFx } from "~studio/resource-authoring/fx/createHttpStudioResourceFilesFx";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { createHttpStudioMcpFx } from "~studio/authoring-mcp/fx/createHttpStudioMcpFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createHttpSoundPreferencesFx } from "~studio/application-settings/fx/createHttpSoundPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createHttpAppearanceAccentPreferencesFx } from "~studio/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";

/** Native renderer data uses the admitted local HTTP connection. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const events = connection.localEvents;
		const projectLayer = Layer.mergeAll(
			Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
			Layer.effect(StudioProjectHost, createHttpStudioProjectHostFx),
			Layer.effect(ProjectResourceUrls, createHttpProjectResourceUrlsFx(connection)),
		).pipe(
			Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
		);
		const dataLayer = Layer.mergeAll(
			Layer.effect(GraphicsPreferences, createHttpGraphicsPreferencesFx(connection)),

			Layer.effect(CursorSizePreferences, createHttpCursorSizePreferencesFx(connection)),

			Layer.effect(SoundPreferences, createHttpSoundPreferencesFx(connection)),
			Layer.effect(
				AppearanceAccentPreferences,
				createHttpAppearanceAccentPreferencesFx(connection),
			),
			projectLayer,
		);
		const studioLayer = Layer.mergeAll(
			Layer.effect(StudioProjectDirectories, createHttpStudioProjectDirectoriesFx),
			Layer.effect(StudioBuildRepository, createHttpStudioBuildRepositoryFx),
			Layer.effect(StudioResourceFiles, createHttpStudioResourceFilesFx),
			Layer.effect(StudioMcp, createHttpStudioMcpFx(events)),
		).pipe(Layer.provideMerge(StudioSessionLayer), Layer.provideMerge(dataLayer));
		return Layer.mergeAll(dataLayer, studioLayer);
	}),
);
