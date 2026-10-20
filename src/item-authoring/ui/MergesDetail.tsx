import { useTranslator } from "~/translation/ui/useTranslator";
import { Combine } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

import { MergeDetail } from "~/item-authoring/ui/MergeDetail";

/** Shows the first authored merge interaction with access to the complete read-only collection. */
export const MergesDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const translator = useTranslator();
	return (
		<div className="grid">
			{item.merge === undefined || item.merge.length === 0 ? (
				<EditorRootCard dataUi="EditorItemMergesDisabledCard">
					<DisabledCapabilityDetail
						actionLabel={translator.textFn("Enable")}
						capability="merges"
						icon={Combine}
						itemUid={item.uid}
						title={translator.textFn("Item merges empty title")}
					/>
				</EditorRootCard>
			) : (
				<div className="grid content-start gap-3">
					{item.merge.slice(0, 1).map((merge, index) => (
						<MergeDetail
							key={`${merge.effect}-${index}`}
							index={index}
							itemUid={item.uid}
							merge={merge}
						/>
					))}
				</div>
			)}
		</div>
	);
};
