# Counters: health, durability, and fatigue

**A [Counter](../glossary.md#counter) names a number that individual [Items](../glossary.md#item) can carry.** Two wolves can have different health and limits; two axes can wear out independently. The project catalogue gives each Counter one stable identity and Name. It contains no shared value or limits.

## Create identities and initial equipment

Open **Counters** to create or rename identities such as Health, Durability or Fatigue. Names are presentation; references keep the same UID when renamed. Each Counter has its own saved detail and Edit form. Its **Used by** view lists authored Item defaults, Conditions and Outcomes; deletion remains blocked while references exist.

In an Item's **Initial Counters**, choose a catalogue identity and set:

- **Initial value:** the value for a newly created instance.
- **Minimum / Maximum:** fixed inclusive limits for that new Counter. Set at least one; use Minimum **0** when negatives make no sense. Initial must fit inside the supplied limits.

Initial Counters are starting equipment. A live instance owns its actual Counter set, values and effective limits, which may include Counters received during a transformation. Inspect the live instance on the Board to see those actual values and limits. Save/load preserves them without reapplying the Item's defaults.

## Change a value

| Need | Configure |
| --- | --- |
| Deal 3 damage | A **Counter** Outcome: Health, **Change → −3**. |
| Heal 4 health | The same Outcome with **Change → 4**. |
| Regenerate | An **Interval** with a direct **Counter → Health → Change 1** Outcome. |
| Spend durability | Require **Durability ≥ 1** in Production **Available**, then add **Counter → Durability → Change −1** to completion Outcomes. |

A change clips at the instance Counter's actual limits: subtracting 3 from Health 2 with Minimum 0 leaves 0. If the instance has no selected Counter, the change does nothing and the other Outcomes continue. It does not create the Counter.

Available checks the starting balance without reserving or spending it. A completion change commits with the complete output; cancelled work and blocked output commit no change. Other actions can change the value during work. Reaching zero has no automatic consequence.

## Check presence and value

**Has Counter — Self** checks whether the actual participant carries the selected identity. It can select any catalogue Counter, even one absent from this Item's Initial Counters. NOT checks absence.

**Counter Value — Self** compares its actual value. Before evaluating AND, OR or NOT, every Counter whose number the complete Condition reads must exist. If any is absent, the entire Condition is false. Therefore `Key present OR Health > 0` fails without Health, even when the key exists, and `NOT (Health > 0)` also fails without Health. A presence-only `NOT Has Health` succeeds without Health. A Condition combining that presence test with a numeric Health read still requires Health.

For health-based death, use **Counter Value — Self → Health → Maximum value 0**, put that Condition on an Interval's Available and choose **Remove** or **Replace → Corpse**. Conditions keep the attempt's snapshot; a later sibling Condition does not see an earlier Counter change in that same attempt.

## Transfer through a transformation

Replace always creates a fresh identity with the target Item's Initial Counters, cancels old work and destroys owned Inventories. Nothing transfers automatically.

Add a separate **Transfer Counter** Outcome after Replace for each Counter that should continue:

1. **Counter → Health → Change −5**.
2. **Replace → Dwarf with pickaxe**.
3. **Transfer Counter → Health**.

The transfer copies Health's value and effective limits immediately before the old Self was removed, including that earlier decrease, into the exact replacement. It overwrites the target's Health completely and works even when the target declares no initial Health. Transferring Health 5 with Maximum 80 replaces a target default of 100/100 with 5/80.

Select one Counter per Outcome. Four transfers are four Outcomes. A missing source Counter leaves the target's defaults unchanged. Transfer without an earlier successful Replace in the same plan does nothing, as does transfer to a replacement already removed. A later failure rolls the entire operation back.

[Try this in the Mini dwarf example.](examples/dwarf-pickaxe.md)

Only the replacement created in that same plan is eligible. Other Self Outcomes still address the retired original identity. Transfer does not copy Jobs, Inventories, Interval phase or interaction sequence, and it does not combine state from consumed inputs or the other interaction participant.

## Self follows the participant

Counter Rules and changes use exact Self. Production uses its owner; Apply/Receive uses the actual Dragged or Target participant of that branch. Item, Group and Any selectors all permit Counter uses, with the same runtime presence rules. Selecting a Group still acts on the one actual participant, never every member.
