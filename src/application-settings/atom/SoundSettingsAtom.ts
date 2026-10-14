import * as Atom from "effect/reactivity/Atom";

import {
	defaultSoundSettings,
	type SoundSettings,
} from "~/application-settings/type/SoundSettings";

/** Renderer-wide authoritative sound mix shared by Game and Editor preview. */
export const SoundSettingsAtom = Atom.make<SoundSettings>(defaultSoundSettings).pipe(
	Atom.keepAlive,
);
