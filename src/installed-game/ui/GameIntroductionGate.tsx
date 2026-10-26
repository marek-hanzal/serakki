import { ModalStyle } from "~/ui/constant/ModalStyle";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ArrowRight } from "lucide-react";
import type { PropsWithChildren } from "react";

import { useGameIntroductionController } from "~/installed-game/ui/useGameIntroductionController";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Markdown } from "~/ui/ui/Markdown";
import { Overlay } from "~/ui/ui/Overlay";

interface GameIntroductionGateProps
	extends useGameIntroductionController.Props,
		PropsWithChildren {}

/** Keeps the playable scene unmounted until the author welcome has been acknowledged. */
export const GameIntroductionGate = ({ game, children }: GameIntroductionGateProps) => {
	const { translate } = useGameTranslation();
	const { translateGameFn } = useGamePackTranslation();

	const { content, pending, continueFn } = useGameIntroductionController({
		game,
	});
	if (content === undefined) return children;
	return (
		<Overlay onCloseFn={() => undefined}>
			<section
				className={`${ModalStyle.panel} flex h-[75vh] w-[37.5vw] min-h-0 flex-col gap-6 p-[var(--ak-modal-padding)]`}
				data-ui="GameIntroduction"
			>
				<div className="min-h-0 flex-1 overflow-y-auto pr-3">
					<Markdown>{translateGameFn("introduction", content)}</Markdown>
				</div>
				<footer className="flex shrink-0 justify-end border-t border-line pt-4">
					<PrimaryButton
						data-action="continue introduction"
						className="gap-2"
						disabled={pending}
						onClick={continueFn}
					>
						{translate("Continue")}
						<ArrowRight className="size-5" />
					</PrimaryButton>
				</footer>
			</section>
		</Overlay>
	);
};
