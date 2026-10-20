import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { type SoundSettings } from "~/application-settings/type/SoundSettings";
import * as Atom from "effect/reactivity/Atom";

/** Renderer-wide authoritative sound mix shared by Game and Editor preview. */
export const SoundSettingsAtom = Atom.make<SoundSettings>(defaultSoundSettings).pipe(
	Atom.keepAlive,
);
