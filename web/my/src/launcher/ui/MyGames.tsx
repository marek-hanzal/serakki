import { Gamepad2 } from "lucide-react";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";

/** The library awaits the account's admitted packs, independently of catalog discovery. */
export const MyGames = () => (
	<EditorSectionPage
		contentClassName="data-[ui-content-mode=scroll]:pb-3"
		header={
			<EditorSectionNavigation
				title={<h1 className="text-base font-semibold">My Games</h1>}
			/>
		}
	>
		<div
			className="my-page-content"
			data-ui="MyGames"
		>
			<div className="my-page-introduction">
				<div className="my-page-symbol">
					<Gamepad2 className="size-7" />
				</div>
				<div>
					<h2>Your adventures, together</h2>
					<p>The games you've unlocked will live here.</p>
				</div>
			</div>
			<div
				className="my-preparation"
				data-ui="MyGamesPreparation"
			>
				<span className="my-preparation-label">Coming soon</span>
				<h3>A home for your games</h3>
				<p>
					We're preparing your library. This is where you'll choose a game and pick up
					your adventure.
				</p>
			</div>
		</div>
	</EditorSectionPage>
);
