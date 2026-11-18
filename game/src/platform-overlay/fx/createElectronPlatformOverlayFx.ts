import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { PlatformOverlayError } from "../error/PlatformOverlayError";
import { PlatformOverlaySchema } from "../schema/PlatformOverlaySchema";
import type { PlatformOverlay } from "../service/PlatformOverlay";

export const createElectronPlatformOverlayFx = (
	getApiFn: () => SerakkiElectronApi.Api["overlay"],
) =>
	Effect.succeed({
		readFx: Effect.tryPromise({
			try: async () => PlatformOverlaySchema.parse(await getApiFn().readFn()),
			catch: (cause) =>
				new PlatformOverlayError({
					message: "Could not read Steam overlay availability.",
					cause,
				}),
		}),
		openFx: (destination) =>
			Effect.tryPromise({
				try: () => getApiFn().openFn(destination),
				catch: (cause) =>
					new PlatformOverlayError({
						message:
							"Could not open the Steam overlay. Check that it is enabled in Steam and launch the game from Steam.",
						cause,
					}),
			}),
	} satisfies PlatformOverlay);
