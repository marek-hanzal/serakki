#include "item-instances/fn/read.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item-instances/schema/filter.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <optional>
#include <string>
#include <vector>

namespace serakki::item::instances::skb3 {

    namespace wire = serakki::skb3;

    serakki::item::instances::Filter read(serakki::skb3::Reader &reader) {
        serakki::item::instances::Filter filter{};
        bool invalid_count = false;
        if (wire::reader::boolean(reader)) {
            const std::size_t n = wire::reader::count(reader, 1);
            if (reader.failed) {
                wire::reader::require_complete(reader);
            }
            if (n == 0 || n > 200) {
                invalid_count = true;
            }
            filter.items.reserve(n);
            for (std::size_t i = 0; i < n; ++i) {
                filter.items.push_back(wire::reader::safe_int(reader, true));
            }
        }
        if (wire::reader::boolean(reader)) {
            filter.definition = wire::reader::uid(reader);
        }
        if (wire::reader::boolean(reader)) {
            const std::size_t n = wire::reader::count(reader, 1);
            if (reader.failed) {
                wire::reader::require_complete(reader);
            }
            if (n == 0 || n > 200) {
                invalid_count = true;
            }
            filter.definitions.reserve(n);
            for (std::size_t i = 0; i < n; ++i) {
                filter.definitions.push_back(wire::reader::uid(reader));
            }
        }
        if (wire::reader::boolean(reader)) {
            filter.space = wire::reader::safe_int(reader, true);
        }
        wire::reader::require_complete(reader);
        if (invalid_count) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "Filter array requires 1..200 entries.");
        }
        return filter;
    }

} // namespace serakki::item::instances::skb3
