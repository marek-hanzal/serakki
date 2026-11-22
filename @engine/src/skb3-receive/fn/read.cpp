#include "skb3-receive/fn/read.hpp"

#include "movement/movement.hpp"
#include "skb3/service/reader.hpp"

namespace serakki::skb3::receive {

neon::ReceiveCommand read(Reader &reader) noexcept {
    return {
        reader.safe_int(true),
        reader.safe_int(true),
        reader.safe_int(true),
        reader.safe_int(true),
    };
}

}
