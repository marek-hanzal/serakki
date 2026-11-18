#pragma once

#include "atmosphere/schema/atmosphere_receipt.hpp"
#include "space/schema/space_receipt.hpp"
#include "wire/service/binary_reply.hpp"
#include "work/schema/job.hpp"

namespace serakki {
    void append_space(BinaryReplyWriter &output, SpaceReceipt space);
    void append_job(BinaryReplyWriter &output, PaidJob job);
    void append_atmosphere(BinaryReplyWriter &output, const AtmosphereReceipt &atmosphere);
} // namespace serakki
