import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";
import { LauncherHeroAsset } from "~studio/launcher/constant/LauncherHeroAsset";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { loadProjectCatalogFx } from "~studio/project-authoring/fx/loadProjectCatalogFx";

/** Publishes Studio's Hero and project catalog branch to the shared launcher before its root hydrator mounts. */
export const bootstrapLauncherFx = Effect.fn("bootstrapLauncherFx")(() =>
	Atom.set(LauncherStartupConfigAtom, {
		heroUrl: LauncherHeroAsset.url,
		heroFx: preloadLauncherHeroFx({
			url: LauncherHeroAsset.url,
		}).pipe(
			Effect.as({
				url: LauncherHeroAsset.url,
			}),
		),
		startupFx: loadProjectCatalogFx({
			refresh: true,
		}).pipe(
			Effect.andThen(
				Atom.getResult(ProjectCatalogAtom, {
					suspendOnWaiting: true,
				}),
			),
			Effect.as({
				defaultPackageId: null,
			}),
		),
	}),
);
