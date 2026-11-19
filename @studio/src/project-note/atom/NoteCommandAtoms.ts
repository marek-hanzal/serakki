import { Effect } from "effect";

import { createNoteCommandAtomsFx } from "~studio/project-note/fx/createNoteCommandAtomsFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

/** Allocates project-scoped commands without acquiring the renderer process capabilities. */
export const NoteCommandAtoms = Effect.runSync(createNoteCommandAtomsFx(RendererCommandRuntime));
