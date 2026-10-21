import { createAboutPortraitImagesFx } from "~/launcher/fx/createAboutPortraitImagesFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";

/** Scoped owner of About portrait URL sessions; only a sole typed failure omits the portraits. */
export const AboutPortraitImagesAtom = RendererCommandRuntime.atom((get) =>
	get
		.result(LauncherStartupAtom, {
			suspendOnWaiting: true,
		})
		.pipe(
			Effect.flatMap(({ defaultPackageId }) => createAboutPortraitImagesFx(defaultPackageId)),
			Effect.catchCause((cause) =>
				Option.isSome(readExactCauseFailureFn(cause))
					? Effect.succeed([])
					: Effect.failCause(cause),
			),
		),
);
