import * as Atom from "effect/unstable/reactivity/Atom";

import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";

/** Manual mode survives an authored-revision rebuild while this Editor route is open. */
export const EditorBoardManualModeAtom = Atom.subscriptionRef((get) => {
	const owner = get(EditorBoardGameResourceOwnerAtom);
	if (owner === undefined) throw new Error("Editor Board game owner is not configured.");
	return owner.manualMode;
}).pipe(Atom.keepAlive);
