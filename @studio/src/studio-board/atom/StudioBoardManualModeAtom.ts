import * as Atom from "effect/reactivity/Atom";

import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";

/** Manual mode survives an authored-revision rebuild while this Studio route is open. */
export const StudioBoardManualModeAtom = Atom.subscriptionRef((get) => {
	const owner = get(StudioBoardGameResourceOwnerAtom);
	if (owner === undefined) throw new Error("Studio Board game owner is not configured.");
	return owner.manualMode;
}).pipe(Atom.keepAlive);
