#include "runtime_id/service/runtime_id_allocator.hpp"

#include <stdexcept>

namespace serakki {
RuntimeIdAllocator::RuntimeIdAllocator(RuntimeId cursor) : cursor_(cursor) {
    if (cursor > max_runtime_id)
        throw std::invalid_argument("Runtime ID cursor exceeds the safe-integer range.");
}
RuntimeId RuntimeIdAllocator::issue() {
    if (cursor_ == max_runtime_id)
        throw std::overflow_error("Runtime ID cursor exhausted.");
    return ++cursor_;
}
} // namespace serakki
