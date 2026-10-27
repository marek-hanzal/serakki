import type { RouteLease } from "~/application-shell/type/RouteLease";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import type { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";

export type HostedGameState =
	| {
			readonly kind: "confirm-new";
			readonly packageId: string;
			readonly title: string;
			readonly titleTranslations?: PackTitleTranslationsSchema.Type;
			readonly pendingIntent?: boolean;
	  }
	| {
			readonly kind: "welcome";
			readonly newGame: boolean;
			readonly entryLease: RouteLease<GameEntry>;
	  }
	| {
			readonly kind: "playing";
			readonly resource: InstalledGameEngineResource;
	  }
	| {
			readonly kind: "failed";
			readonly error: unknown;
	  };
