#include "skb3-instances/fn/read.hpp"
#include "skb3/service/reader.hpp"
#include "error/failure.hpp"
#include "studio-instances/schema/filter.hpp"

#include <cstddef>
#include <vector>
#include <optional>
#include <string>

namespace serakki::skb3::instances {

serakki::studio::instances::Filter read(Reader &reader) {
    serakki::studio::instances::Filter filter{};
    bool invalid_count = false;
    if (reader.read_bool()) {
        const std::size_t n = reader.count(1);
        if (reader.failed()) reader.require_complete();
        if (n == 0 || n > 200) invalid_count = true;
        filter.items.reserve(n);
        for (std::size_t i = 0; i < n; ++i) filter.items.push_back(reader.safe_int(true));
    }
    if (reader.read_bool()) filter.definition = reader.uid();
    if (reader.read_bool()) {
        const std::size_t n = reader.count(1);
        if (reader.failed()) reader.require_complete();
        if (n == 0 || n > 200) invalid_count = true;
        filter.definitions.reserve(n);
        for (std::size_t i = 0; i < n; ++i) filter.definitions.push_back(reader.uid());
    }
    if (reader.read_bool()) filter.space = reader.safe_int(true);
    reader.require_complete();
    if (invalid_count) throw neon::Failure(neon::WireErrorCode::invalid_message, "Filter array requires 1..200 entries.");
    return filter;
}

}
