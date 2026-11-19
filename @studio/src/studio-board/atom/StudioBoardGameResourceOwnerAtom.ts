import * as Atom from "effect/reactivity/Atom";

import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

/** React readiness and SubscriptionRef projection of the exact Context-owned Board capability. */
export const StudioBoardGameResourceOwnerAtom = Atom.make<StudioBoardGameResource | undefined>(
	undefined,
).pipe(Atom.keepAlive);
