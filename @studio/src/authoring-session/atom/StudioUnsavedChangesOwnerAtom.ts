import * as Atom from "effect/reactivity/Atom";

import type { StudioUnsavedChangesService } from "~studio/authoring-session/type/StudioUnsavedChangesService";

/** Configured process owner for mounted Studio drafts and their leave decision. */
export const StudioUnsavedChangesOwnerAtom = Atom.make<StudioUnsavedChangesService | undefined>(
	undefined,
).pipe(Atom.keepAlive);
