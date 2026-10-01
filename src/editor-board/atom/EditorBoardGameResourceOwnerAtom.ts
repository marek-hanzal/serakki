import * as Atom from "effect/reactivity/Atom";

import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

/** React readiness and SubscriptionRef projection of the exact Context-owned Board capability. */
export const EditorBoardGameResourceOwnerAtom = Atom.make<EditorBoardGameResource | undefined>(
	undefined,
).pipe(Atom.keepAlive);
