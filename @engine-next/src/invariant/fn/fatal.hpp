#pragma once

#include <string_view>

namespace serakki::inline next {
    // A broken internal invariant or exhausted process resource. The engine never
    // recovers: native hosts abort, WASM traps and its instance becomes terminal.
    [[noreturn]] void fatal(std::string_view what) noexcept;
} // namespace serakki::inline next

// Internal invariants. Checked builds verify both kinds. Release builds skip an
// SK_ASSERT unevaluated and let the optimizer assume an SK_ASSUME, so a false
// assumption there is undefined behavior; parity, sanitizer and fuzz runs must
// also exercise release builds. SK_ASSUME takes only cheap expressions without
// calls the compiler cannot see through.
#ifdef SK_CHECKED
#define SK_ASSERT(condition)                                                                       \
    do {                                                                                           \
        if (!(condition)) [[unlikely]]                                                             \
            ::serakki::next::fatal("Invariant failed: " #condition);                               \
    } while (false)
#define SK_ASSUME(condition) SK_ASSERT(condition)
#else
#define SK_ASSERT(condition) static_cast<void>(sizeof(!(condition)))
#define SK_ASSUME(condition) [[assume(condition)]]
#endif
