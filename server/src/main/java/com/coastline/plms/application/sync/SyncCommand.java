package com.coastline.plms.application.sync;

import java.time.Instant;
import java.util.UUID;

import tools.jackson.databind.JsonNode;

/**
 * A change of library data made on a device (UC-23 step 1). The device creates the id, so that a command sent
 * twice is applied only once. {@code createdAt} is the time on the device when the change was made (offline
 * changes keep their original time).
 */
public record SyncCommand(UUID id, String type, JsonNode payload, Instant createdAt) {
}
