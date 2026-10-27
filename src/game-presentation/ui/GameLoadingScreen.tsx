import logoUrl from "../../../.pr/brand/serakki-logo.png?url";
import miniLogoUrl from "../../../.pr/brand/serakki-mini-logo.png?url";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { LauncherHero } from "~/launcher/ui/LauncherHero";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

/** Cold entry has no prior screen to retain and needs no installed Game or launcher services. */
export const GameLoadingScreen = () => {
	const { translate } = useGameTranslation();
	return (
		<div
			data-ui="GameLoadingScreen"
			className="size-full min-h-0 min-w-0"
		>
			<ActionLoadingScreen
				label={translate("Loading game…")}
				hero={<LauncherHero src={SerakkiBuild.mode === "mini" ? miniLogoUrl : logoUrl} />}
			/>
		</div>
	);
};
