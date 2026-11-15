#pragma once

#include "runtime_id/schema/runtime_id.hpp"

namespace serakki {
// One session owner issues every runtime role. Draft rollback never copies or
// rewinds this cursor; portable saves retain its last-issued value.
class RuntimeIdAllocator {
  public:
    explicit RuntimeIdAllocator(RuntimeId cursor = 0);
    RuntimeIdAllocator(const RuntimeIdAllocator &) = delete;
    RuntimeIdAllocator &operator=(const RuntimeIdAllocator &) = delete;
    [[nodiscard]] RuntimeId cursor() const noexcept { return cursor_; }
    [[nodiscard]] RuntimeId issue();

  private:
    RuntimeId cursor_{};
};
} // namespace serakki
