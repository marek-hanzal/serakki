#pragma once

#include <string_view>

namespace serakki::inline next {
    // A broken internal invariant or exhausted process resource. The engine never
    // recovers: native hosts abort, WASM traps and its instance becomes terminal.
    [[noreturn]] void fatal(std::string_view what) noexcept;
} // namespace serakki::inline next

// Internal invariants. Checked builds verify them; release builds let the
// optimizer assume them, so a false invariant there is undefined behavior and
// parity, sanitizer and fuzz runs must also exercise release builds.
#ifdef SK_CHECKED
#define SK_ASSERT(condition)                                                                       \
    do {                                                                                           \
        if (!(condition)) [[unlikely]]                                                             \
            ::serakki::next::fatal("Invariant failed: " #condition);                               \
    } while (false)
#else
#define SK_ASSERT(condition) [[assume(condition)]]
#endif
