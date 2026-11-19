import type { PropsWithChildren, ReactNode } from "react";
import { ArrowLeft, Settings2 } from "lucide-react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
import { SettingsStatus } from "~studio/application-settings/ui/SettingsStatus";
import { Scrollable } from "~studio/ui/ui/Scrollable";
import { LinkButton } from "~studio/ui/ui/LinkButton";

/** Shares settings chrome while the host owns tabs, navigation and the exact settings model. */
export const SettingsPanel = ({
	children,
	tabs,
	contentTransitionName,
}: PropsWithChildren<{
	readonly tabs: ReactNode;
	readonly contentTransitionName?: string;
}>) => {
	const { translate } = useGameTranslation();
	const model = useModelContext();
	return (
		<section
			className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto]"
			data-ui="Settings"
		>
			<header className="flex min-w-0 items-center gap-6 border-b border-line px-[var(--ak-panel-padding)] py-3">
				<h1 className="inline-flex shrink-0 items-center gap-2 text-lg font-semibold">
					<Settings2 className="size-5 text-accent" />
					{translate("Settings")}
				</h1>
				<Scrollable
					as="nav"
					axis="horizontal"
					className="border-l border-line pl-3 text-sm"
					data-ui="SettingsSectionTabs"
				>
					<div className="flex min-w-max items-center gap-1">{tabs}</div>
				</Scrollable>
			</header>
			<Scrollable
				className="p-[var(--ak-panel-padding)]"
				data-ui="SettingsContent"
				style={{
					viewTransitionName: contentTransitionName,
				}}
			>
				{children}
			</Scrollable>
			<footer
				className="flex h-16 min-w-0 items-center gap-4 border-t border-line px-[var(--ak-panel-padding)] py-3"
				data-ui="SettingsFooter"
			>
				<LinkButton
					data-action="go back"
					className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
					cursorIntent={model.blocked ? "progress" : undefined}
					disabled={model.blocked}
					onClick={model.goBackFn}
				>
					<ArrowLeft className="size-4" />
					{translate("Back")}
				</LinkButton>
				<div className="min-w-0 flex-1">
					<SettingsStatus />
				</div>
			</footer>
		</section>
	);
};
