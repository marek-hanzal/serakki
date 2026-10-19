import * as Atom from "effect/reactivity/Atom";

import { readEditorAudioFormatsFx } from "~/audio-authoring/fx/readEditorAudioFormatsFx";

/** Decoder availability belongs to this browser document and survives Music/SFX navigation. */
export const EditorAudioFormatsAtom = Atom.make(readEditorAudioFormatsFx).pipe(Atom.keepAlive);
