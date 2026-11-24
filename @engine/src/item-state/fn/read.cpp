#include "item-state/fn/read.hpp"

#include "board-location/fn/read.hpp"
#include "board-location/schema/location.hpp"
#include "counter-state/fn/read.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <optional>
#include <vector>

namespace serakki::item::state::skb3 {

    namespace wire = serakki::skb3;

    ItemState read(serakki::skb3::Reader &reader, bool &invalid_numbers) {
        const auto throw_if_read_failed = [&] {
            if (reader.failed) {
                wire::reader::require_complete(reader);
            }
        };
        ItemState item{};
        item.id = wire::reader::safe_int(reader, true);
        item.revision = wire::reader::safe_int(reader, true);
        const std::uint8_t item_flags = wire::reader::flags(reader, 7U);
        if (item_flags & 1U) {
            item.hold = wire::reader::safe_int(reader, true);
        }
        item.def_uid = wire::reader::uid(reader);
        item.location = serakki::board::location::skb3::read(reader);
        throw_if_read_failed();
        if (item_flags & 2U) {
            const std::size_t counter_count = wire::reader::count(reader, 3);
            throw_if_read_failed();
            item.counters.emplace();
            item.counters->reserve(counter_count);
            for (std::size_t counter_index = 0; counter_index < counter_count; ++counter_index) {
                const serakki::uid::Uid counter_uid = wire::reader::uid(reader);
                const auto counter_state = serakki::counter::state::skb3::read(reader, invalid_numbers);
                item.counters->push_back({counter_uid, counter_state});
            }
            std::ranges::sort(*item.counters, {}, &ItemCounterState::uid);
        }
        if (item_flags & 4U) {
            const std::size_t interval_count = wire::reader::count(reader, 2);
            throw_if_read_failed();
            item.schedule.emplace();
            item.schedule->reserve(interval_count);
            for (std::size_t interval_index = 0; interval_index < interval_count; ++interval_index) {
                const serakki::uid::Uid interval_uid = wire::reader::uid(reader);
                const std::uint64_t remaining_ms = wire::reader::safe_int(reader, false);
                throw_if_read_failed();
                item.schedule->push_back({interval_uid, remaining_ms});
            }
            std::ranges::sort(*item.schedule, {}, &ItemIntervalState::uid);
        }
        return item;
    }

} // namespace serakki::item::state::skb3
