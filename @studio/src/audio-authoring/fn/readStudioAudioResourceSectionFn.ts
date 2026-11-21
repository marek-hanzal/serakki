import type { StudioAudioResourceSection } from "~studio/audio-authoring/type/StudioAudioResourceSection";

/** Resolves an untrusted Music or SFX route segment to its section; unknown segments read as `view`. */
export const readStudioAudioResourceSectionFn = (value: string): StudioAudioResourceSection =>
	value === "edit" || value === "delete" ? value : "view";
