#pragma once

#include <cstdint>

// The u32 failure identities the engine reports, mirrored by the host's
// `EngineErrorCode`; the high word names the failure family.
namespace serakki::inline next::failure_code {
    inline constexpr std::uint32_t invalid_message = 0x00010001, invalid_native_arguments = 0x00010002,
                                   invalid_native_receiver = 0x00010003;
    inline constexpr std::uint32_t invalid_runtime = 0x00020001, runtime_invalid = 0x00020002;
    inline constexpr std::uint32_t cheat_mode_disabled = 0x00030002;
    inline constexpr std::uint32_t unsupported_operation = 0x00040001;
    inline constexpr std::uint32_t runtime_not_empty = 0x00050002, condition_evaluation = 0x00050005,
                                   space_not_found = 0x0005000e;
    inline constexpr std::uint32_t item_not_found = 0x00060002;
    inline constexpr std::uint32_t native_engine_failure = 0x00090001;
} // namespace serakki::inline next::failure_code
