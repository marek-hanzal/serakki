#pragma once

#include "condition/schema/instruction.hpp"
#include "condition/schema/operand.hpp"
#include "condition/schema/pattern_cell.hpp"
#include "condition/schema/prerequisite.hpp"
#include "condition/schema/probe.hpp"
#include "condition/schema/program.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <vector>

namespace serakki::condition {

    /*
     * All Conditions admitted for a Config. Authored UIDs bind references at
     * Construct. Session reads by dense program index and uses shared tables
     * to keep each program small and its instruction walk contiguous.
     */
    struct Catalog {
        /* Programs in admission order. Compiled gates store these indices. */
        std::vector<Program> programs;

        /* Group frames reserved once when a Session starts. */
        std::size_t max_stack_depth = 0;

        /* Maps an authored Condition UID to its program index. */
        serakki::flat_map::Map<uid::Uid, definition::Index> by_uid;

        /* The concatenated instruction trees. Branch addresses are absolute here. */
        std::vector<Instruction> code;

        /* Context checks grouped into a contiguous slice per program. */
        std::vector<Probe> probes;

        /* Numeric Counter checks grouped into a contiguous slice per program. */
        std::vector<Prerequisite> prerequisites;

        /* Leaf arguments addressed by individual instructions. */
        std::vector<Operand> operands;

        /* Neighbor cell assertions addressed by Pattern operands. */
        std::vector<PatternCell> pattern_cells;
    };

} // namespace serakki::condition
