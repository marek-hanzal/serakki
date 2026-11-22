#include "runtime-undo/service/rewind_guard.hpp"

#include "runtime-undo/schema/mark.hpp"
#include "runtime/service/runtime.hpp"

namespace serakki::runtime::undo {

RewindGuard::RewindGuard(Runtime &runtime, Mark pin)
    : runtime_(runtime), from_(runtime.rewind_cursor()), to_(pin), marks_(runtime.snapshot_marks()) {
    if (to_ < from_) runtime_.rewind_range(from_, to_);
}

/* Reads at the current mark only need this comparison on scope exit. */
[[gnu::always_inline]] RewindGuard::~RewindGuard() {
    if (to_ < from_) runtime_.replay_range(to_, from_, marks_);
}

}
