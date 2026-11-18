import type { TutorialUid } from "~/game-onboarding/constant/TutorialUid";

export type TutorialSpaceUid = (typeof TutorialUid.space)[keyof typeof TutorialUid.space];
