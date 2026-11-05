import { DropHelp } from "~/production-authoring/ui/DropHelp";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { OrderHelp } from "~/production-authoring/ui/OrderHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const SpaceHelp = () => (
	<StudioPageHelp
		title="Spaces"
		content={
			<>
				<Markdown>
					{
						"**Spaces define playable areas.** A Space can be a continent, a clearing or a backpack interior. Give it a name, dimensions, starting Items and an Atmosphere. Links use its stable identity, so changing the name keeps every reference intact.\n\n### Arrange the Board\nUse **General** to set the name, width and height. In **Board**, choose a tool in the right panel or press **1–5**. **Move Items** uses ordinary drag and swaps occupied cells. Select an **Item brush** to paint the same Item by click and drag; **Erase Items** clears placements. Right-click an Item to remove its placement. **Disable cells** and **Enable cells** paint the playable shape, including internal holes. Items remain visible as dim guides while painting the mask. Save removes Items left on disabled cells. Enable a cell again before saving to keep its Item. Placements outside the dimensions still need to be moved or erased before Save. The enclosing width and height stay unchanged; shrinking removes excluded coordinates outside the new bounds, and expanding adds enabled cells. At least one cell must remain enabled.\n\nThe grid fits the available width and height; tools scroll separately. If the grid moves or changes size during a drag, start a new drag to continue. Cells you already painted stay as they are.\n\nIn **General**, a preview shows the Space at noon with its chosen Atmosphere and starting Items. It follows your draft without running the game. Items use their base appearance; guides on disabled cells stay in the Board editor.\n\n### Use the Space\nA **Space** operation enters the shared global instance of the selected definition. An **Inventory** operation opens the instance belonging to that exact Item. Both select from this same catalogue; the definition has no global or Inventory mode. Returning preserves its Items and work. **Reset Space** explicitly rebuilds an instance and discards its contents.\n\n**Project → Board** chooses the starting Space and which global instances initialize when the game starts. Every existing instance simulates, including Inventory instances, whether or not the player is viewing it.\n\n### Automatic behavior\nAdd recipes directly under **Reactions**, **Interval** or **Lifetime**. Each candidate has a **Weight** and can use an **Available** Condition from this Space's **Conditions**. **Reactions** waits for an eligible Line while its Condition stays true; **Interval** tries once per pulse; **Lifetime** tries once at zero without destroying the room. Every initialized global or Inventory instance owns independent saved phase and activations, including offscreen. Inputs select Board material or an exact query Counter payer. Space has no Self Item: Self mutations and Inventory-owner operations are unavailable. Set an enabled execution origin in General when the geometric center is masked.\n\n### Choose the mood\nUse **Atmosphere** to choose colors and lighting. Follow its link to edit the shared Atmosphere. An outdoor Space can follow day and night while a Cave uses fixed, dim lighting.\n\nEach Space owns its dimensions. Project default dimensions apply only when creating a new definition."
					}
				</Markdown>
				<DropHelp />
				<OrderHelp />
			</>
		}
	/>
);
