import { Effect } from "effect";

import { readProjectResourceUrlFn } from "~/project-authoring/fn/readProjectResourceUrlFn";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

/** Native protocol URLs retain their version identity independently of renderer leases. */
export const createElectronProjectResourceUrlsFx = () =>
	Effect.succeed({
		openSessionFx: Effect.succeed({
			readUrlFn: readProjectResourceUrlFn,
		}),
	} satisfies ProjectResourceUrls);
