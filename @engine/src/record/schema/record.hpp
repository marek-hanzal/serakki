#pragma once

/* Complete types of the Record variant's alternatives. */
// IWYU pragma: begin_exports
#include "counter-record/schema/counter_change_record.hpp"
#include "item-record/schema/consume_record.hpp"
#include "item-record/schema/disappear_record.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "item-record/schema/move_record.hpp"
#include "item-record/schema/place_record.hpp"
#include "item-record/schema/remove_record.hpp"
#include "item-record/schema/spawn_record.hpp"
#include "item-record/schema/swap_record.hpp"
#include "job-record/schema/job_record.hpp"
#include "space-record/schema/navigation_record.hpp"
#include "space-record/schema/reset_record.hpp"
// IWYU pragma: end_exports

#include <variant>

namespace serakki::record {

    /*
     * What happened during a command. The empty alternative reserves a position
     * so a record can precede the nested operations it caused.
     */
    using Record = std::variant<
        std::monostate,
        serakki::job::record::JobRecord,
        serakki::space::record::ResetRecord,
        serakki::item::record::MoveRecord,
        serakki::item::record::PlaceRecord,
        serakki::item::record::SwapRecord,
        serakki::item::record::InteractionRecord,
        serakki::item::record::DisappearRecord,
        serakki::counter::record::CounterChangeRecord,
        serakki::item::record::RemoveRecord,
        serakki::item::record::SpawnRecord,
        serakki::item::record::ConsumeRecord,
        serakki::space::record::NavigationRecord>;

} // namespace serakki::record
