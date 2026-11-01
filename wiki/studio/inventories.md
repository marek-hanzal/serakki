# Inventories and travel

**A Space is a room design.** A portal can enter its shared global room; a chest can own a separate room made from the same design.

| Outcome | Use it for |
| --- | --- |
| **Space** | Enter a shared location, such as Workshop. |
| **Inventory** | Enter the acting Item’s own room, such as a chest interior. |
| **Previous Space** | Return to the last room left. Without history, nothing happens. |
| **Drop → Destination** | Transport Items without moving the player’s view. |

## Make an opening chest

1. Create a **Chest room** Space and a **Chest** Item.
2. On Chest, add a **Logic → Lines → Open chest** Line with a Guaranteed **Inventory** Outcome. Select Chest room as its Space.
3. In **Behavior → Production**, enable Production, bind Open chest, set **Duration (seconds) → 0**, and select **Default**. Save.
4. Add an **Exit** Item to Chest room. Give it the same kind of zero-duration default Production, using **Previous Space** instead of Inventory.

Place two chests on a test Board. Open each: they use the same layout but have independent contents. Returning to a chest preserves its room and work.

## Put a fruit into it

Define the receiving interaction on **Chest**:

1. Add a **Store item** Line with a Guaranteed **Drop - Local** Outcome. Set **Place → Self**, **Destination → Inventory**, Space **Chest room**, and **Inventory owner → Merge Target Item**.
2. In **Behavior → Merges**, add a binding with **Interaction owner → When receiving**.
3. Choose **Branch → Dragged Item**, click **Configure branch**, and add **Store item**. Leave the Target Item branch unconfigured. Save.

**Try it:** drag an ordinary Fruit onto Chest, then open Chest. The same Fruit has moved into its room. The storage interaction itself does not navigate there.

The dragged Item’s own matching Merge takes priority over a receiver binding. Test with an Item that has no competing interaction first.

[Check branch order, captured locations, and rollback.](merges.md)

## Keep identity and contents in mind

- Moving the chest preserves its room. **Replace destroys the old room** and creates a fresh chest; opening that new chest initializes its own room.
- **Destroying the chest destroys its Inventory and nested contents.** An Inventory is not independent global storage.
- **Reset Space** rebuilds the selected room from its starting layout, discarding its current contents and work.
- Every initialized room keeps simulating, even while another room is viewed.

For portals, use a **Space** Outcome on an ordinary Line. For automatic movement of goods, choose a Drop’s **Global Space**, **Inventory**, or **Previous Space** destination.

Previous Space is one remembered room, not a stack of visits. Without history, Previous navigation does nothing; Previous transport blocks its whole attempt. A global or Inventory transport uses the exact chosen destination and does not fall back to another room.

[Control which rooms start immediately.](project.md#choose-the-beginning)
