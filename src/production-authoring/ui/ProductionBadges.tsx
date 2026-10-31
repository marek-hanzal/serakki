import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** Shows the authored Default of one Production binding. */
export const ProductionBadges = ({
	production,
}: {
	readonly production: Pick<ProductionSchema.Type, "default">;
}) =>
	production.default ? (
		<span className="shrink-0 rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-xs font-medium normal-case tracking-normal text-foreground">
			Default
		</span>
	) : null;
