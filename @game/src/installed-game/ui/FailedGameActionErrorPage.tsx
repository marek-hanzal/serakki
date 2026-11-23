import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useFailedGameActionController } from "~/installed-game/ui/useFailedGameActionController";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";

/** The failed-bootstrap discard route retains the exact displayed failure's retry consent. */
export const FailedGameActionErrorPage = ({ error }: useFailedGameActionController.Props) => {
	const { translate } = useGameTranslation();
	const controller = useFailedGameActionController({
		error,
	});
	const copy = controller.saveFailure
		? {
				title: "Save recovery failed",
				description:
					"Couldn't delete this save. Your other saves are unchanged. The game won't load automatically.",
				retryLabel: "Retry cleanup",
			}
		: {
				title: "Game exit failed",
				description:
					"Couldn't clean up after the game failed to start. No saves were deleted, and any game opened since then is unchanged.",
				retryLabel: "Retry exit",
			};
	return (
		<ActionErrorPage
			description={translate(copy.description)}
			title={translate(copy.title)}
		>
			<PrimaryButton
				data-action={copy.retryLabel.toLowerCase()}
				disabled={controller.blocked}
				onClick={controller.retryFn}
			>
				{translate(copy.retryLabel)}
			</PrimaryButton>
		</ActionErrorPage>
	);
};
