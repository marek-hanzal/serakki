# From clicks to production orders

Build a sawmill the player can first operate by hand, then supply with order tickets, and finally automate.

Create **Log**, **Plank**, **Sawmill**, **Plank order** and **Automation module** Items using [Studio setup](../overview.md). Leave free Board cells beside the sawmill for its products.

## Start with one manual job

1. On **Sawmill**, open **Behavior → Production → Enable → View Production Lines → Create Production action → Line**. Name the recipe **Saw plank**.
2. In **View inputs → Create input → Materials**, select **Log**, **Quantity → 1**, **Search area → Close**.
3. Choose **Set up outcomes → Direct outcomes → Create outcome → Drop - Local**. Select **Plank** and set both quantity bounds to **1**.
4. Set **Duration (mm:ss) → 2** and **Default → Yes**. In **Item**, set **Primary activation → Default Production**, then save.

Place the sawmill beside three Logs. Click it once. One Log is spent immediately and a Plank appears after two seconds. Click again after it finishes to make another.

Each click attempts one start. A busy sawmill or missing Log refuses it. Adding a Log later makes a new click possible.

## Give the player a batch ticket

A **Plank order** holds the number of runs still requested.

1. On Plank order, choose **Item → View counters → Create counter**. Name it **Units**, set **Initial value → 3**, **Minimum → 0**, and **Maximum → 3**.
2. In **Behavior → Reactions**, create **Order finished**. Its Condition is **Counter Value — Self → Units**, **Maximum value → 0**, **Upper comparison → At most**, with Minimum value cleared.
3. Give that Reaction **Direct outcomes → Remove** and save.
4. In Sawmill's Production list, duplicate **Saw plank** and name the copy **Fulfil plank order**. Keep **Saw plank** as Default.
5. On the copy, add **Counter cost**. Set **Whose Counter? → Selected Items**, **Item → Plank order**, **Search area → Close**, **Counter → Units**, **Cost → 1**. Keep its existing Log input, duration and Plank result, then save.

The Counter cost requires one unit from one eligible nearby ticket. It pays together with the Log when work starts. The final paid job can finish after the exhausted ticket removes itself.

### Let the ticket request work

1. On **Plank order**, choose **Behavior → Interval → Create interval** and set **Period (mm:ss) → 1**.
2. Open **View outcomes → Create outcome → Order**. Set **Target → Selected Item → Sawmill**, **Search area → Close**, and **Production Line → Fulfil plank order**. Save.

Place one Plank order and three Logs beside the sawmill. The ticket attempts a start every second. A successful start spends one Log and one Unit. While the sawmill is busy, the ticket keeps its remaining Units and tries again at its next pulse.

After three successful starts, the ticket disappears. The last job finishes its Plank. Try with one Log first, then add the other two later.

## Move dispatch into the factory

Let an **Automation module** switch this room to factory-controlled orders.

1. On **Sawmill**, create an **Interval** with **Period (mm:ss) → 1**.
2. Open its **Available → Set up rules → Item exists**. Select **Automation module**, **Search area → Any**.
3. Add **View outcomes → Create outcome → Order**, **Target → Self**, **Production Line → Fulfil plank order**. Save.
4. On Plank order's Interval, add **Available → Set up rules → Item exists**, select **Automation module**, **Search area → Any**, and set **Must not be met**. Save.

With the module present, each sawmill attempts its own work and pays Units from nearby orders. Tickets retain their Counter and cleanup Reaction. Removing the module lets tickets dispatch again on their next pulse. **Any** makes this switch apply throughout the current Space.

Try two sawmills with enough Logs but only one remaining Unit on a nearby order. Exactly one can spend that unit and start the ordered recipe. Several tickets provide more work; each start selects one eligible payer.

For continuous production, point the factory Interval at **Saw plank** instead. It then needs Logs and the module, and keeps producing while supply and output space permit it.

## Build progression around the pieces

Give the player access to **Sawmill** first, **Plank orders** later, and the **Automation module** after that. Author recipes or rewards that create those Items. The player can see the requested quantity on tickets, move them between workshops and choose where to spend scarce Logs.

**Units pays for a start.** Later cancellation keeps that unit spent. A full output area holds the already-paid Job until its Plank fits. [Compare start, completion and rollback.](../orders.md#start-and-completion)

Next [Order](../orders.md) · [Counter costs](../counters.md#change-a-value-or-charge-for-an-action) · [Inputs](../inputs.md)
