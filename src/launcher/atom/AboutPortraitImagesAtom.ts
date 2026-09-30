import { createAboutPortraitImagesFx } from "~/launcher/fx/createAboutPortraitImagesFx";
import { RendererAtomRuntime } from "~/application-runtime/atom/RendererAtomRegistry";
import { Effect } from "effect";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";

/** Scoped renderer owner of the canonical Serakki About portrait object URLs. */
export const AboutPortraitImagesAtom = RendererAtomRuntime.atom((get) =>
	get
		.result(LauncherStartupAtom, {
			suspendOnWaiting: true,
		})
		.pipe(
			Effect.flatMap(({ defaultPackageId }) => createAboutPortraitImagesFx(defaultPackageId)),
			Effect.catch(() => Effect.succeed([])),
		),
);
