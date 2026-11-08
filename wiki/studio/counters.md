# Counters: health, durability, and fatigue

**A [Counter](../glossary.md#counter) stores a number on each copy of an [Item](../glossary.md#item).** Two wolves can have different health; two axes can wear out independently. You choose what the number means and what changes it.

| Model | Starting value and limits | Changes |
| --- | --- | --- |
| **Health** | 10, between 0 and 10 | Damage subtracts; healing adds. |
| **Durability** | 3, between 0 and 3 | Each use pays 1; repair restores points. |
| **Fatigue** | 0, between 0 and 10 | Work adds 2; resting subtracts 3. |
| **Charge** | 5, between 0 and 5 | A spell pays charge; a charger replenishes it. |

## Create a Counter

Open **View counters** in the [Item](../glossary.md#item) editor or open **[Counter](../glossary.md#counter)** from a [Rule](../glossary.md#rule) or [Outcome](../glossary.md#outcome). Choose **Create counter** and set:

- **Name:** the label shown in Studio and to players, such as **Health**. Pack translations use this same Name; renaming preserves references.
- **Initial value:** the value of a new copy.
- **Minimum / Maximum:** fixed inclusive limits. Set at least one; use Minimum **0** when negatives make no sense. Initial must fit between the supplied limits.

Limits belong to the Item definition and do not change during play. For different stats, author separate Item definitions, such as Wolf and Level 2 Wolf. [Replace](../glossary.md#replace) can switch definitions, but creates a fresh identity and resets Counters to the new definition's Initial values.

Save, then inspect an instance on the [Board](../glossary.md#board) to see its value and limits.

## Change a value

| Need | Configure |
| --- | --- |
| Deal 3 damage | A [Line](../glossary.md#production-recipe)’s **[Counter](../glossary.md#counter)** [Outcome](../glossary.md#outcome): Health, **Change → −3**. |
| Heal 4 health | The same Outcome with **Change → 4**. |
| Regenerate | An [Item](../glossary.md#item) **[Interval](../glossary.md#interval)** of five seconds with a direct **Counter → Health → Change 1** Outcome. |
| Spend durability | Require **Durability ≥ 1** in [Production](../glossary.md#production) **[Available](../glossary.md#available)**, then add **Counter → Durability → Change −1** to completion Outcomes. |

An Outcome clips at the limits: with Minimum 0, subtracting 3 from Health 2 leaves 0. An Available [Condition](../glossary.md#condition) checks the starting balance without reserving or spending it. A completion Counter change commits with the complete output; cancelled work and blocked output commit no change. Other actions and regeneration can change the balance during work.

**Try a three-use tool:** give it Durability 3, require Durability ≥ 1 in the action Line's Available, and subtract 1 in its completion Outcomes. After three completed uses, the next start fails the Condition. A repair Line with **Counter → Change → 3** restores it.

For the [hammer interaction](examples/hammer-house.md), require **Durability ≥ 1** in the Dragged Item branch's Available Condition and add **Counter → Durability → −1**. The Target branch can [Order](../glossary.md#order) Foundation's Production. A Target [Self](../glossary.md#self) Counter change would address Foundation.

## Make zero mean something

> **Zero does not automatically kill or break an [Item](../glossary.md#item).** Author the consequence.

For health-based death:

1. Add a **[Counter Value — Self](../glossary.md#counter)** [Rule](../glossary.md#rule) for Health. Clear **Minimum value**, set **Maximum value → 0**, and keep **Upper comparison → At most**.
2. Put it in a [Condition](rules.md#build-a-requirement).
3. Add an **[Interval](../glossary.md#interval)**, set its **Period (mm:ss)** to **1**, and select that [Condition](../glossary.md#condition) as **[Available](../glossary.md#available)**.
4. Choose **View outcomes → Create outcome**, then **[Remove](../glossary.md#remove)** or **[Replace](../glossary.md#replace) → Corpse**.

For [Production](../glossary.md#production), require durability only at start through **Available** and subtract it in completion [Outcomes](../glossary.md#outcome). Put retirement after the Counter change when appropriate; later Outcome Conditions still read the completion snapshot, so do not expect a sibling zero-value Condition to see the preceding decrease. An independent zero-value removal timer destroys the owner and its paid work; use it only when that destruction is the intended gameplay consequence.

## Self follows the participant

[Counter](../glossary.md#counter) [Rules](../glossary.md#rule) and [Outcomes](../glossary.md#outcome) use exact [Self](../glossary.md#self). A [Production](../glossary.md#production) completion changes its own Counter. [Apply](../glossary.md#apply)/[Receive](../glossary.md#receive) changes the exact participant of each branch: Dragged changes the tool, Target changes the receiving [Item](../glossary.md#item). Both branches and a nested [Order](../glossary.md#order) commit together; a rejected start rolls back the complete interaction.

Studio offers Counters declared by that actual subject. The defining Item can use its own Counters with **Item**, **[Group](../glossary.md#group)** or **Any** selectors: **Apply → Dragged Item**, **Receive → Target Item**. To read or change a Counter on the other participant, select a specific **Item**: **Apply → Target Item**, **Receive → Dragged Item**. This also applies to Counter Rules in that participant’s [Available](../glossary.md#available) [Conditions](../glossary.md#condition), including [weighted sets](../glossary.md#weighted-sets) and individual Outcomes. A Group with one member or matching Counter [UIDs](../glossary.md#uid) does not grant access. Other Conditions on the Item are unaffected.

**[Replace](../glossary.md#replace) creates a fresh copy with its own Initial values**, even for the same definition. It also cancels old work and destroys owned [Inventories](../glossary.md#inventory). Use a positive Counter change to heal or repair the existing Item and preserve its state.
