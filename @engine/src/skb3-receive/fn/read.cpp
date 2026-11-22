#include "skb3-receive/fn/read.hpp"

#include "receive/schema/command.hpp"
#include "skb3-reader/fn/read.hpp"

namespace serakki::skb3::receive {

serakki::receive::Command read(Reader &reader) noexcept {
    return {
        reader::safe_int(reader, true),
        reader::safe_int(reader, true),
        reader::safe_int(reader, true),
        reader::safe_int(reader, true),
    };
}

}
