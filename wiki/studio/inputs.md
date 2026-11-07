# Inputs and crafting

**Inputs describe what a Line needs before it can run.** Use Item materials for ingredients and tools, or Counter costs for energy and wear.

## Choose the requirement

Open **View inputs → Create input** on the recipe under its trigger in **Behavior**.

| Input | What happens | Example |
| --- | --- | --- |
| **Materials — Consume** | Permanently spend matching Item copies when Production starts, or in the immediate attempt. | Two Wood and one Stone become a house. |
| **Materials — Reserve** | Require matching copies without spending them. Production holds them for the job and returns them afterward. | Keep a hammer available while crafting. |
| **Counter cost** | One Item pays a fixed amount from its Counter. | Spend energy or one durability point. |

For materials, set **Required item** to a specific Item, Group or explicit Any, then choose **Quantity** and **Search area**. Quantity is the exact positive number of matching Items needed for one run.

A material slot accepts only its configured quantity. Production can collect a partial batch while waiting for the rest; an immediate attempt needs the complete batch.

## Cook fish with a reusable pan

Create **Raw fish**, **Cooked fish**, **Pan**, and **Stove**. On Stove:

1. Open **Behavior → Production**, then choose **Enable → View Production Lines → Create Production action → Line**. Name it **Cook fish**.
2. Add **Materials — Consume → Raw fish**, Quantity **1**.
3. Add **Materials — Reserve → Pan**, Quantity **1**.
4. Set both Search areas to **Close** and add **Set up outcomes → Direct outcomes → Create outcome → Drop - Local**. Select **Cooked fish** and set both quantity bounds to **1**.
5. Set **Default → Yes** on Cook fish, and set its duration. Under **Item**, choose **Primary activation → Default Production**, then save.

Place the Stove, fish and pan beside each other. Click the Stove to start delivery. Work begins once the fish and pan arrive: the fish is permanently spent at that start. On completion, Cooked fish appears and the same pan returns.

## Match the trigger

| Trigger | How materials are used |
| --- | --- |
| **Production** | Delivers materials and waits for a complete batch. Successful start spends Consume ingredients and holds Reserve tools during work. |
| **Reaction / Apply / Receive** | Takes eligible materials directly from the Board; Reserve checks their presence in place. A blocked attempt spends nothing. |
| **Item Interval / Lifetime** | Takes ready Board materials and pays Counter costs atomically with Outcomes. Missing inputs skip this event. |
| **Space Interval / Lifetime** | Can use direct Board materials and query Counter costs. |

**Close** includes diagonals. Material searches use available Board Items; a busy producer is not an ordinary spare ingredient. A Rule finding an Item is not proof that the same Item can be consumed now.

Dropping an Item onto the producer does not feed these Inputs. That gesture follows [manual Apply / Receive or Swap rules](interactions.md#what-a-player-drop-chooses); Production delivers its own selected ingredients.

Consume destroys the selected copy, its stored belongings and its Inventories at successful start. It cannot spoil or count toward later Conditions during work. Ingredients still waiting in delivery or input storage remain alive and keep aging. Reserve tools also remain alive during work.

> **Cancellation is not a refund.** Started Production has already spent Consume ingredients and Counter costs. Cancelling does not consume them again or restore them. Reserved tools are returned through the normal release process.

[A blocked return can also prevent cancellation.](outcome-flow.md#production-already-paid-at-start)

[Counter costs](counters.md#change-a-value-or-charge-for-an-action) · [Build with an Apply / Receive](examples/hammer-house.md)
