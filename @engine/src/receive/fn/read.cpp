#include "receive/fn/read.hpp"

#include "receive/schema/command.hpp"
#include "skb3-reader/fn/read.hpp"

namespace serakki::receive::skb3 {

    namespace wire = serakki::skb3;

    serakki::receive::Command read(serakki::skb3::Reader &reader) noexcept {
        return {
            wire::reader::safe_int(reader, true),
            wire::reader::safe_int(reader, true),
            wire::reader::safe_int(reader, true),
            wire::reader::safe_int(reader, true),
        };
    }

} // namespace serakki::receive::skb3
