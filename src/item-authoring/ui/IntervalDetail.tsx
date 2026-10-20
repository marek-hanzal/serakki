import { Clock } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { ProductionDetail } from "~/item-authoring/ui/ProductionDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";

/** Presents authored interval timing and owned lines. */
export const IntervalDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const translator = useTranslator();
	const timer = item.interval;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="EditorIntervalDetail"
		>
			{timer === undefined ? (
				<EditorRootCard dataUi="EditorIntervalDisabledCard">
					<DisabledCapabilityDetail
						capability="interval"
						itemUid={item.uid}
						actionLabel={translator.textFn("Enable")}
						icon={Clock}
						title={translator.textFn("No Interval configured")}
						summary={translator.textFn("Item interval empty title")}
						size="large"
					/>
				</EditorRootCard>
			) : (
				<EditorRootCard dataUi="EditorIntervalScheduleCard">
					<DetailFacts>
						<DetailFact
							label={translator.textFn("Interval")}
							description={<Mx label="Authored Interval summary help" />}
							value={formatDurationFn(timer.intervalMs)}
						/>
					</DetailFacts>
				</EditorRootCard>
			)}
			{timer === undefined ? null : (
				<ProductionDetail
					item={item}
					kind="interval"
				/>
			)}
		</div>
	);
};
