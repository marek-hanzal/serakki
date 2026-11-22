#pragma once

#include "runtime-undo/schema/mark.hpp"
#include "runtime-undo/schema/replay_marks.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::undo {

/*
 * Lets a reader observe an earlier point in a command. The destructor
 * replays the traversed mutations and restores the caller's draft view,
 * which may itself be pinned by an outer reader.
 */
class RewindGuard {
  public:
    RewindGuard(Runtime &runtime, Mark pin);
    ~RewindGuard();
    RewindGuard(const RewindGuard &) = delete;
    RewindGuard &operator=(const RewindGuard &) = delete;

  private:
    Runtime &runtime_;
    Mark from_;
    Mark to_;
    ReplayMarks marks_;
};

}
