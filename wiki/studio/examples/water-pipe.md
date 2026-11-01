# Fill a water pipe

Paint a row of pipes that fills from a water source on its left.

## Create the Items

Start with [Studio setup](../overview.md). Use distinct dry and wet Artwork.

| Item | Group |
| --- | --- |
| Water source | water-fed |
| Dry pipe | — |
| Wet pipe | water-fed |

On **Water source**, open **Explore → Group**. Under **Groups**, type **water-fed**, and choose **Create group**. Give **Wet pipe** the same group. Save both.

## Set it up

1. Edit **Dry pipe → Logic → RuleSets**. Add **Water at inlet**, then add a **Pattern** Rule.
2. Select the **Left** cell. Set **Requirement → Item**, then **Select → Group → water-fed**. Leave every other cell ignored.
3. In **Logic → Conditions**, add **Water at inlet** and a **Rule groups** entry pointing to that RuleSet.
4. In **Logic → Lines**, add **Fill**, with no Inputs. Under **Outcomes**, add one set, a **Guaranteed** roll, then **Replace**. Set **Item → Wet pipe**.
5. In **Behavior → Reactions**, add **Fill when supplied**. Choose Condition **Water at inlet**, then add Line **Fill**, Weight **1**. Save.

## Try it

Place this row and open Board in **Default** mode:

**Water source → Dry pipe → Dry pipe → Dry pipe**

The connected pipes become wet. Try the layout again with a gap: filling stops there. For an elbow, create another pipe definition with its inlet **Above**, **Below**, or **Right**.

### Make it drain too

On **Wet pipe**, repeat the Pattern and Reaction setup with **Must not be met**, and use **Replace → Dry pipe**. Moving the source away then dries the row.

> **Pitfall:** This passes wet/dry state, not water volume or pressure. Each replacement is a fresh pipe. Without the second Reaction, pipes stay wet. Connected Reactions can settle in one step.

Next: [Rules and Conditions](../rules.md) · [Lines and actions](../gameplay.md)
