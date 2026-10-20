import { RulesDetail } from "~/item-authoring/ui/RulesDetail";
import { Hourglass } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { ProductionDetail } from "~/item-authoring/ui/ProductionDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";

/** Presents authored lifetime timing, rules and owned lines. */
export const LifetimeDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const translator = useTranslator();
	const timer = item.lifetime;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="EditorLifetimeDetail"
		>
			{timer === undefined ? (
				<EditorRootCard dataUi="EditorLifetimeDisabledCard">
					<DisabledCapabilityDetail
						capability="lifetime"
						itemUid={item.uid}
						actionLabel={translator.textFn("Enable")}
						icon={Hourglass}
						title={translator.textFn("No Lifetime configured")}
						summary={translator.textFn("Item lifetime empty title")}
						size="large"
					/>
				</EditorRootCard>
			) : (
				<EditorRootCard dataUi="EditorLifetimeScheduleCard">
					<DetailFacts>
						<DetailFact
							label={translator.textFn("Lifetime")}
							description={<Mx label="Authored Lifetime summary help" />}
							value={formatDurationFn(timer.durationMs)}
						/>
						<DetailFact
							label={translator.textFn("Timer")}
							description={<Mx label="Lifetime status help" />}
							value={translator.textFn(timer.enable ? "Enabled" : "Disabled")}
						/>
					</DetailFacts>
					<RulesDetail rules={timer.rules} />
				</EditorRootCard>
			)}
			{timer === undefined ? null : (
				<ProductionDetail
					item={item}
					kind="lifetime"
				/>
			)}
		</div>
	);
};
