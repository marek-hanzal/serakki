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
			className="grid max-w-208 gap-8 px-4 py-5"
			data-ui="MyGames"
		>
			<div className="flex items-center gap-4">
				<div className="grid size-14 shrink-0 place-items-center rounded-3xl border border-accent/30 bg-accent/8 text-accent">
					<Gamepad2 className="size-7" />
				</div>
				<div>
					<h2 className="text-[1.375rem] font-semibold">Your adventures, together</h2>
					<p className="mt-[0.35rem] text-sm leading-[1.5] text-muted">
						The games you've unlocked will live here.
					</p>
				</div>
			</div>
			<div
				className="rounded-xl border border-line bg-surface p-6"
				data-ui="MyGamesPreparation"
			>
				<span className="text-[0.6875rem] font-semibold tracking-[0.12em] text-accent uppercase">
					Coming soon
				</span>
				<h3 className="mt-3 text-lg leading-[1.5] font-semibold">A home for your games</h3>
				<p className="mt-2 max-w-140 text-sm leading-[1.7] text-muted">
					We're preparing your library. This is where you'll choose a game and pick up
					your adventure.
				</p>
			</div>
		</div>
	</EditorSectionPage>
);
