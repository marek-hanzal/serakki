import { createAboutPortraitImagesFx } from "~/launcher/fx/createAboutPortraitImagesFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

/** Scoped renderer owner of the canonical Serakki About portrait object URLs. */
export const AboutPortraitImagesAtom = RendererCommandRuntime.atom(createAboutPortraitImagesFx());
