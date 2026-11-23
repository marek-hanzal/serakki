#pragma once

#include <cstdint>

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::outcome {
struct Scratch;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
struct Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::simulation {

struct Scratch;

/*
 * Advances a finite number of fixed steps inside the command transaction.
 * Each step credits and completes its Job cohort, pulses Intervals, then
 * advances Atmosphere transitions and settles Space history. Work created
 * during the step waits for a later cohort.
 */
void advance(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::random::RandomService &random,
    std::uint64_t steps,
    Scratch &scratch,
    serakki::outcome::Scratch &outcomes,
    serakki::production::input::Scratch &inputs
);

}
