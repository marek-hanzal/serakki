import type { DesktopDownloadSchema } from "../schema/DesktopDownloadSchema";

/** Pause both Linux editions until the Steam overlay crash is understood. */
export const readDesktopDownloadUnavailableReasonFn = (file: DesktopDownloadSchema.Type) =>
	file.endsWith(".AppImage") ? "Linux downloads are temporarily unavailable." : undefined;
