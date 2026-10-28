import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useFailedGameActionController } from "~/installed-game/ui/useFailedGameActionController";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { match } from "ts-pattern";

/** Both failed-bootstrap routes retain the exact displayed failure's retry consent. */
export const FailedGameActionErrorPage = ({ error, from }: useFailedGameActionController.Props) => {
	const { translate } = useGameTranslation();
	const controller = useFailedGameActionController({
		error,
		from,
	});
	const copy = match(from)
		.with("/desktop/action/recover-game-save", () => ({
			title: "Save recovery failed",
			description:
				"Couldn't delete this save. Your other saves are unchanged. The game won't load automatically.",
			resetLabel: "Retry cleanup",
		}))
		.with("/desktop/action/discard-failed-game", () => ({
			title: "Game exit failed",
			description:
				"Couldn't clean up after the game failed to start. No saves were deleted, and any game opened since then is unchanged.",
			resetLabel: "Retry exit",
		}))
		.exhaustive();
	return (
		<ActionErrorPage
			error={error}
			description={translate(copy.description)}
			resetDisabled={controller.blocked}
			resetFn={controller.retryFn}
			resetLabel={copy.resetLabel}
			title={translate(copy.title)}
		/>
	);
};
