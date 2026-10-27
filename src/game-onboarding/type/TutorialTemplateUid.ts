import type { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";

export type TutorialTemplateUid = (typeof TutorialConfig.templates)[number]["uid"];
