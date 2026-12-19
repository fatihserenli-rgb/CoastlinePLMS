package com.coastline.plms.application.sync;

import java.util.UUID;

/**
 * One changed row sent to a device: its type ("mediaItem", "copy", …), id, version and current data.
 * A removed row is sent with {@code deleted = true}.
 */
public record EntityChange(String type, UUID id, long version, boolean deleted, Object data) {
}
