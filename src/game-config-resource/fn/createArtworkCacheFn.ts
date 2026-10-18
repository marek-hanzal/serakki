import { join } from "node:path";
import type { prepareGameArtworkFx } from "../fx/prepareGameArtworkFx";

/** Disposable desktop Artwork derivatives, separate from authored resources. */
export const createArtworkCacheFn = (projectRoot: string): prepareGameArtworkFx.Cache => ({
	directory: join(projectRoot, ".serakki-cache", "artwork-jsquash"),
});
