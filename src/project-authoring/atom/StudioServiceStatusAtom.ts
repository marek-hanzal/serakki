import * as Atom from "effect/reactivity/Atom";

import type { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";

type StudioServiceStatus =
	| {
			readonly type: "starting";
	  }
	| StudioProjectHost.ServiceStatus;

/** Latest studio-service readiness snapshot, independent from gameplay startup. */
export const StudioServiceStatusAtom = Atom.make<StudioServiceStatus>({
	type: "starting",
}).pipe(Atom.keepAlive);
