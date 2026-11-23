#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::condition {
struct Scratch;
}

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::skb3::production::status {

/*
 * Streams Studio's production status for one owner. The active Job and
 * each Recipe report their own gates. Rule and material blockers follow
 * authored order so Studio can locate the causes of a refused start.
 */
void write(
    Writer &writer,
    serakki::runtime::Runtime &world,
    serakki::identity::Identity owner_id,
    serakki::condition::Scratch &condition_scratch,
    serakki::production::input::Scratch &input_scratch
);

}
