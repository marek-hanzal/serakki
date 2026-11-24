#pragma once

#include "job-state/schema/job_state.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::item {
    struct Items;
}

namespace serakki::job::runtime {
    struct JobRuntime;
}

namespace serakki::recipe {
    struct Catalog;
}

namespace serakki::job::state {

    /*
     * Captures an already-resolved live Job for publication or persistence.
     * The owner and Recipe slots supply stable identities. The supplied Job
     * timeline fixes the point at which remaining work is observed.
     */
    [[nodiscard]] JobState capture(
        const serakki::job::runtime::JobRuntime &job,
        const serakki::item::Items &items,
        const serakki::recipe::Catalog &recipes,
        serakki::time::Milliseconds timeline
    ) noexcept;

} // namespace serakki::job::state
