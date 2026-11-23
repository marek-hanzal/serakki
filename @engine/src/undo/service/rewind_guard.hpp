#pragma once

#include "undo/schema/mark.hpp"
#include "undo/schema/replay_marks.hpp"

namespace serakki::session {
struct Session;
}

namespace serakki::undo {

/*
 * Lets a reader observe an earlier point in a command. The destructor
 * replays the traversed mutations and restores the caller's draft view,
 * which may itself be pinned by an outer reader.
 */
class RewindGuard {
  public:
    RewindGuard(serakki::session::Session &session, Mark pin);
    ~RewindGuard();
    RewindGuard(const RewindGuard &) = delete;
    RewindGuard &operator=(const RewindGuard &) = delete;

  private:
    serakki::session::Session &session_;
    Mark from_;
    Mark to_;
    ReplayMarks marks_;
};

}
