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
2. On Chest, choose **Behavior → Production → Enable → View Production Lines → Create Production action → Outcomes**. Add an **Inventory** Outcome and select Chest room as its Space. Return to **Production Line** and name it **Open chest**.
3. Set Open chest’s **Duration (mm:ss) → 0** and **Default → Yes**. Under **Item**, set **Primary activation → Default Production**, then save.
4. Add an **Exit** Item to Chest room. Give it the same kind of zero-duration default Production, using **Previous Space** instead of Inventory.

Place two chests on a test Board. Open each: they use the same layout but have independent contents. Returning to a chest preserves its room and work.

## Put a fruit into it

Define the receiving interaction on **Chest**:

1. Open **Behavior → Receive**, choose **Create Receive rule**, and set **Receive from → Any**.
2. In **Dragged Item**, choose **Set up outcomes → Direct outcomes → Create outcome → Drop - Local**. Set **Place → Self**, **Destination → Inventory**, Space **Chest room**, and **Inventory owner → Target Item**.
3. Leave **Target Item** unconfigured and save.

**Try it:** drag an ordinary Fruit onto Chest, then open Chest. The same Fruit has moved into its room. The storage interaction itself does not navigate there.

The first matching Apply on the dragged Item takes priority over Receive. Apply Any shadows all Receive rules. Test with an Item that has no competing interaction first.

[Check branch order, captured locations, and rollback.](interactions.md)

## Keep identity and contents in mind

- Moving the chest preserves its room. **Replace destroys the old room** and creates a fresh chest; opening that new chest initializes its own room.
- **Destroying the chest immediately destroys its Inventory, nested rooms, contents and work**, even while the player is inside. There are no refunds. The player returns to the project’s starting global room and sees an explanation naming the lost room. Previous Space does not choose this forced return.
- **Reset Space** rebuilds the selected exact room from the chosen design, discarding its current contents and work while preserving the room identity. A player viewing that surviving room stays there and sees a brief rebuild notice.
- Items in every initialized room keep simulating. Unseen rooms run more slowly; returning resumes ordinary pacing.

Keep the project’s starting room safe: it is also the player’s home for forced returns. A return uses that room’s existing state. If you rebuild Village as Ruins, the player returns to those Ruins; arrival does not restore Village or its initial contents. Later explicit navigation in the same action still chooses the final destination, and the explanation follows that result. Changing a Material preserves the Item and its rooms, without a travel or rebuild message.

For portals, use a **Space** Outcome on an ordinary Line. For automatic movement of goods, choose a Drop’s **Global Space**, **Inventory**, or **Previous Space** destination.

Previous Space is one remembered room, not a stack of visits. Without history, Previous navigation does nothing; Previous transport blocks its whole attempt. A global or Inventory transport uses the exact chosen destination and does not fall back to another room.

[Control which rooms start immediately.](project.md#choose-the-beginning)

A Drop without an explicit destination uses its captured placement anchor. An explicit Global Space, Inventory or Previous destination without coordinates starts nearest-free placement at the actual destination center. Portal Items and their Lines do not influence this origin; arriving there does not run Receive again. Capacity, masks and claims still apply.
