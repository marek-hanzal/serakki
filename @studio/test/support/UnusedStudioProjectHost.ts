import { Effect } from "effect";

import type { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";

/** A desktop project host whose actions are outside the focused test's ownership. */
export const UnusedStudioProjectHost = {
	readServiceStatusFx: Effect.die("Unexpected Studio readiness read."),
	refreshProjectFx: () => Effect.die("Unexpected Studio project refresh."),
	subscribeProjectChangesFx: () => Effect.die("Unexpected Studio project subscription."),
	importJsonDirectoryFx: Effect.die("Unexpected Studio project import."),
	openProjectDirectoryFx: () => Effect.die("Unexpected Studio project folder."),
	dismissInvalidProjectFx: () => Effect.die("Unexpected Studio project dismissal."),
} satisfies StudioProjectHost.Service;
