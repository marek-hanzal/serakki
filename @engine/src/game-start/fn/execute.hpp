#pragma once

namespace serakki::record {
struct Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::game::start {

/*
 * Initializes the configured Global Spaces and their Boards in authored
 * order, then selects Home. The Runtime must be empty. The caller owns
 * the savepoint and settles the resulting records.
 */
void execute(serakki::runtime::Runtime &runtime, serakki::record::Records &records);

}
