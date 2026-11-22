#pragma once

#include "runtime-undo/schema/marks.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::undo {

/*
 * Rolls back writes in this scope unless the caller commits. An accepted
 * inner scope still belongs to the outer transaction. Rollback also restores
 * whether the draft was dirty when the scope began.
 */
class Savepoint {
  public:
    explicit Savepoint(Runtime &runtime) noexcept;
    ~Savepoint();
    Savepoint(const Savepoint &) = delete;
    Savepoint &operator=(const Savepoint &) = delete;

    void commit() noexcept;

  private:
    Runtime *runtime_;
    Marks marks_;
    bool dirty_at_entry_;
};

}
