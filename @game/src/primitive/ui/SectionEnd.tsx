import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** Marks the end of a content section before its trailing scroll space. */
export const SectionEnd = ({ children }: { readonly children?: ReactNode }) => {
	const { translate } = useGameTranslation();
	return (
		<div
			className="flex items-center justify-center gap-1.5 py-1 text-xs font-medium text-subtle"
			data-ui="SectionEnd"
		>
			<Check className="size-3.5" />
			<span>{children ?? translate("End of section")}</span>
		</div>
	);
};
