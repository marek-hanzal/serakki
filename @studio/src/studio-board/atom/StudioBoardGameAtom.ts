import * as Atom from "effect/reactivity/Atom";

import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";

/** Board UI projection of the process-owned studio-game lifecycle state. */
export const StudioBoardGameAtom = Atom.subscriptionRef((get) => {
	const owner = get(StudioBoardGameResourceOwnerAtom);
	if (owner === undefined) throw new Error("Studio Board game owner is not configured.");
	return owner.state;
}).pipe(Atom.keepAlive);
