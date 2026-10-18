import type { GameDocumentNavigation } from "../type/GameDocumentNavigation";
import { Button } from "~/ui/ui/Button";

export const GameFailure = ({
	error,
	reloadFn,
	returnToMyFn,
}: {
	readonly error: unknown;
} & GameDocumentNavigation) => (
	<main
		className="grid size-full place-items-center bg-canvas text-foreground"
		data-ui="HostedGameFailure"
	>
		<section className="grid w-[34rem] gap-4 rounded-2xl border border-line bg-modal p-6">
			<h1 className="text-xl font-semibold">This game could not continue</h1>
			<p className="text-sm text-muted">
				{error instanceof Error ? error.message : String(error)}
			</p>
			<Button
				data-action="reload game"
				onClick={reloadFn}
			>
				Reload game
			</Button>
			<Button
				data-action="return to hub"
				onClick={returnToMyFn}
			>
				Return to Hub
			</Button>
		</section>
	</main>
);
