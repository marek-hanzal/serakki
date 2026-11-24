#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::state {

    /**
     * State of one Counter on an Item. The UID resolves the authored Counter.
     * The value and bounds represent this Item's own Counter after gameplay.
     */
    struct ItemCounterState {
        /**
         * UID of the Counter definition. Restore uses it to resolve the live
         * Counter index in the current Config.
         */
        serakki::uid::Uid uid = 0;

        /**
         * Current value and effective bounds. Restore preserves these bounds so
         * subsequent Counter changes follow the rules of this exact Item state.
         */
        counter::state::CounterState state{};
    };

} // namespace serakki::item::state
