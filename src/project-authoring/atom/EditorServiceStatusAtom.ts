import * as Atom from "effect/reactivity/Atom";

import type { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";

type EditorServiceStatus =
	| {
			readonly type: "starting";
	  }
	| EditorProjectHost.ServiceStatus;

/** Latest editor-service readiness snapshot, independent from gameplay startup. */
export const EditorServiceStatusAtom = Atom.make<EditorServiceStatus>({
	type: "starting",
}).pipe(Atom.keepAlive);
