import type { PropsWithChildren } from "react";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Button } from "~/ui/ui/Button";
import { useDesktopDownloadController } from "./useDesktopDownloadController";

interface DesktopDownloadButtonProps extends useDesktopDownloadController.Props {
	readonly variant?: "card" | "link";
	readonly className?: string;
}

/** One click owns fresh issuance and its audit; no destination survives as a reusable UI link. */
export const DesktopDownloadButton = ({
	file,
	children,
	disabled,
	variant = "link",
	className,
}: PropsWithChildren<DesktopDownloadButtonProps>) => {
	const {
		disabled: downloadDisabled,
		unavailableReason,
		failed,
		downloadFn,
	} = useDesktopDownloadController({
		file,
		disabled,
	});
	const Control = variant === "card" ? Button : LinkButton;
	return (
		<span
			data-ui="DesktopDownloadButton"
			className="flex min-w-0 flex-col items-start"
		>
			<Control
				data-action={`download ${file}`}
				disabled={downloadDisabled}
				className={className}
				onClick={downloadFn}
			>
				{children}
			</Control>
			{unavailableReason !== undefined ? (
				<span className="mt-2 text-xs text-muted">{unavailableReason}</span>
			) : null}
			{failed ? (
				<span className="mt-1 text-xs text-error">
					The download couldn’t start. Try again.
				</span>
			) : null}
		</span>
	);
};
