#pragma once

#include "undo/schema/marks.hpp"

namespace serakki::session {
struct Session;
}

namespace serakki::undo {

/*
 * Rolls back writes in this scope unless the caller commits. An accepted
 * inner scope still belongs to the outer transaction. Rollback also restores
 * whether the draft was dirty when the scope began.
 */
class Savepoint {
  public:
    explicit Savepoint(serakki::session::Session &session) noexcept;
    ~Savepoint();
    Savepoint(const Savepoint &) = delete;
    Savepoint &operator=(const Savepoint &) = delete;

    void commit() noexcept;

  private:
    serakki::session::Session *session_;
    Marks marks_;
    bool dirty_at_entry_;
};

}
