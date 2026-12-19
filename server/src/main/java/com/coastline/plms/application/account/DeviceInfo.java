package com.coastline.plms.application.account;

/** Description of the device a user logs in from, e.g. "Chrome on Windows" / "Windows". */
public record DeviceInfo(String deviceName, String platform) {

    public DeviceInfo {
        deviceName = clean(deviceName, "Unknown device", 100);
        platform = clean(platform, "Unknown", 40);
    }

    private static String clean(String value, String fallback, int max) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        String v = value.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }
}
