#include "runtime-undo/service/savepoint.hpp"

#include "runtime/service/runtime.hpp"

namespace serakki::runtime::undo {

Savepoint::Savepoint(Runtime &runtime) noexcept
    : runtime_(&runtime), marks_(runtime.begin_tx()), dirty_at_entry_(runtime.dirty_) {}

Savepoint::~Savepoint() {
    if (runtime_) {
        runtime_->rollback_tx(marks_);
        runtime_->dirty_ = dirty_at_entry_;
    }
}

void Savepoint::commit() noexcept {
    if (runtime_) {
        runtime_->commit_tx();
        runtime_ = nullptr;
    }
}

}
