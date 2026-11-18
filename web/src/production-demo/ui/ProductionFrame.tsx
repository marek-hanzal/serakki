import type { useProductionDemoController } from "./useProductionDemoController";
import { useProductionFrame } from "./useProductionFrame";
/** Production controls have their own style and runtime realm, like the Board and Studio previews. */
export default function ProductionFrame(props: useProductionDemoController.Props) {
	const ref = useProductionFrame(props);
	return (
		<iframe
			ref={ref}
			src="/production-demo"
			title="Serakki production workshop"
			style={{
				width: "100%",
				height: "100%",
				border: 0,
			}}
		/>
	);
}
