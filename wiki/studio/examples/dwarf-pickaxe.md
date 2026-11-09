# Equip a dwarf and keep its health

In Mini's **The Dwarf Workshop** experiment, a Pickaxe changes the Dwarf's appearance and available actions. Health and Fatigue follow the dwarf through both equipment changes.

## Set up both forms

1. Create **Health** and **Fatigue** in **[Counters](../../glossary.md#counter)**. Give **Dwarf** Initial Counters of Health **80** (bounds **0–100**) and Fatigue **2** (bounds **0–10**).
2. Create **Dwarf with Pickaxe** with its own artwork. Give it a Fatigue default of **0** (bounds **0–4**), and leave Health out of its Initial Counters so you can see the transfer equip it.

## Equip and put down the tool

On **Pickaxe**, choose **Behavior → [Apply](../../glossary.md#apply)** and create a rule with **Apply to → Item → Dwarf**. Set up **[Direct outcomes](../../glossary.md#direct-outcomes)** in both branches:

| Branch | Outcomes in order |
| --- | --- |
| **Dragged Item** | **[Remove](../../glossary.md#remove)** to spend the loose Pickaxe. |
| **Target Item** | **Counter → Health → Change −5**, **[Replace](../../glossary.md#replace) → Dwarf with Pickaxe**, **[Transfer Counter](../../glossary.md#transfer-counter) → Health**, **Transfer Counter → Fatigue**. |

On Dwarf with Pickaxe, add a zero-duration [Production recipe](../../glossary.md#production-recipe) named **Put down pickaxe**. Its sequence is **Replace → Dwarf**, **Transfer Counter → Health**, **Transfer Counter → Fatigue**, **[Drop - Local](../../glossary.md#drop) → Pickaxe** (quantity **1**). Use **Item interface → Production** to offer this recipe alongside any work or rest actions.

## Try it

On the live [Board](../../glossary.md#board), drag Pickaxe onto Dwarf. The equipped dwarf shows Health **75** with maximum **100** and Fatigue **2** with maximum **10**. Transfer copies the old value and bounds, including the Health change before Replace. Run **Put down pickaxe** and let the next eligible [Tick](../../glossary.md#tick) finish it. The same values now appear on the plain dwarf and a loose Pickaxe lands nearby.

Try putting down the tool with no free output cell. The ready job waits with the equipped dwarf still present. Making room lets the complete transformation finish. [Read the transfer rules.](../counters.md#transfer-through-a-transformation)
