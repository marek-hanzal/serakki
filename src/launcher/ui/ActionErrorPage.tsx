import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import type { PropsWithChildren } from "react";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { FailureScreen } from "~/ui/ui/FailureScreen";

interface ActionErrorPageProps extends PropsWithChildren {
	readonly error: unknown;
	readonly resetFn?: () => void;
	readonly resetDisabled?: boolean;
	readonly resetLabel?: string;
	readonly description: string;
	readonly onBackFn?: () => void;
	readonly title: string;
}

/** Keeps one route-action failure visible with only its explicitly supplied actions. */
export const ActionErrorPage = ({
	description,
	onBackFn,
	resetFn,
	resetDisabled = false,
	resetLabel = "Retry",
	title,
	children,
}: ActionErrorPageProps) => {
	const { translate } = useGameTranslation();

	return (
		<FailureScreen
			dataUi="ActionErrorPage"
			panelDataUi="ActionErrorPanel"
			title={title}
			description={description}
			action={
				<div className="flex flex-wrap justify-center gap-3">
					{children}
					{resetFn === undefined ? null : (
						<PrimaryButton
							data-action={resetLabel.toLowerCase()}
							disabled={resetDisabled}
							onClick={resetFn}
						>
							{translate(resetLabel)}
						</PrimaryButton>
					)}
					{onBackFn === undefined ? null : (
						<PrimaryButton
							data-action="go back"
							onClick={onBackFn}
						>
							{translate("Back")}
						</PrimaryButton>
					)}
				</div>
			}
		/>
	);
};
