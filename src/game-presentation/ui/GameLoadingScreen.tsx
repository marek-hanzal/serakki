import logoUrl from "../../../.pr/brand/serakki-logo.png?url";
import miniLogoUrl from "../../../.pr/brand/serakki-mini-logo.png?url";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

/** Cold entry has no prior screen to retain and needs no installed Game or launcher services. */
export const GameLoadingScreen = () => (
	<main
		data-ui="GameLoadingScreen"
		className="grid size-full place-items-center bg-canvas [background:var(--ak-game-entry-background)]"
	>
		<img
			src={SerakkiBuild.mode === "mini" ? miniLogoUrl : logoUrl}
			alt="Serakki"
			draggable={false}
			className="w-[min(48rem,70vw)] object-contain"
		/>
	</main>
);
