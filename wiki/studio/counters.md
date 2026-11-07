# Counters: health, durability, and fatigue

**A Counter stores a number on each copy of an Item.** Two wolves can have different health; two axes can wear out independently. You choose what the number means and what changes it.

| Model | Starting value and limits | Changes |
| --- | --- | --- |
| **Health** | 10, between 0 and 10 | Damage subtracts; healing adds. |
| **Durability** | 3, between 0 and 3 | Each use pays 1; repair restores points. |
| **Fatigue** | 0, between 0 and 10 | Work adds 2; resting subtracts 3. |
| **Charge** | 5, between 0 and 5 | A spell pays charge; a charger replenishes it. |

## Create a Counter

Open **View counters** in the Item editor or open **Counter** from a Rule, Input or Outcome. Choose **Create counter** and set:

- **Name:** the label shown in Studio and to players, such as **Health**. Pack translations use this same Name; renaming preserves references.
- **Initial value:** the value of a new copy.
- **Minimum / Maximum:** fixed inclusive limits. Set at least one; use Minimum **0** when negatives make no sense. Initial must fit between the supplied limits.

Limits belong to the Item definition and do not change during play. For different stats, author separate Item definitions, such as Wolf and Level 2 Wolf. Replace can switch definitions, but creates a fresh identity and resets Counters to the new definition's Initial values.

Save, then inspect an instance on the Board to see its value and limits.

## Change a value or charge for an action

| Need | Configure |
| --- | --- |
| Deal 3 damage | A Line’s **Counter** Outcome: **Whose Counter? → Self**, Health, **Change → −3**. |
| Heal 4 health | The same Outcome with **Change → 4**. |
| Regenerate | An input-free Line adding 1 Health, assigned to an Item **Interval** of five seconds. |
| Spend durability | **View inputs → Create input → Counter cost**, **Self**, Durability, **Cost → 1**. |

An Outcome clips at the limits: with Minimum 0, subtracting 3 from Health 2 leaves 0. A **Counter cost** instead requires the complete amount without crossing the fixed Minimum; it never makes a partial payment. Production pays when work starts; queueing does not reserve points, and cancelling started work does not refund them.

**Try a three-use tool:** give it Durability 3 and charge 1 on its action Line. After three uses, the next attempt cannot pay. A repair Line with **Counter → Change → 3** restores it.

For the [hammer Apply / Receive](examples/hammer-house.md), create a separate **Wear hammer** Line with **Counter cost → Self → Durability → 1** and no Outcomes. Assign it to **Dragged Item**, keeping **Build house** in **Target Item**. This pays from Hammer; putting that cost on Build house would instead address Foundation.

## Make zero mean something

> **Zero does not automatically kill or break an Item.** Author the consequence.

For health-based death:

1. Add a **Counter Value — Self** Rule for Health. Clear **Minimum value**, set **Maximum value → 0**, and keep **Upper comparison → At most**.
2. Put it in a [Condition](rules.md#build-a-requirement).
3. Make a Line with **Remove**, or **Replace → Corpse**.
4. Add a **Reaction** using that Condition and Line.

## Target other Items deliberately

For a Counter cost or Outcome, **Selected Items** lets you choose the exact Item and Search area.

| Use | Matching behavior |
| --- | --- |
| Counter cost | One matching instance must pay the whole cost. Balances do not combine. |
| Counter Outcome | Changes every matching instance. |

Counter Rules always read **Self**. In Apply / Receive, Self is the Item running that branch. A shared Condition can use Counter UIDs that exist on every possible participant.

**Replace creates a fresh copy with its own Initial values**, even for the same definition. It also cancels old work and destroys owned Inventories. Use a positive Counter change to heal or repair the existing Item and preserve its state.

Next: [make fatigue slow work with an Influence](influences.md#make-fatigue-slow-work).
