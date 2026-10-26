import { ArrowLeft } from "lucide-react";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { twMerge } from "tailwind-merge";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

type BackButtonProps = ComponentPropsWithoutRef<typeof PrimaryButton>;

/** Renders the canonical primary back action with its shared directional cue. */
export const BackButton = forwardRef<HTMLButtonElement, BackButtonProps>(
	({ children, className, ...props }, ref) => {
		const { translate } = useGameTranslation();
		return (
			<PrimaryButton
				data-action="go back"
				ref={ref}
				className={twMerge("mx-auto gap-2", className)}
				{...props}
			>
				<ArrowLeft className="size-4" />
				{children ?? translate("Back")}
			</PrimaryButton>
		);
	},
);

BackButton.displayName = "BackButton";
