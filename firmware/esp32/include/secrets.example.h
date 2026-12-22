// Copy this file to secrets.h (git ignored) and fill in real values.
#pragma once

// Network 1: home or lab WiFi.
#define WIFI_SSID_1 "your-wifi-name"
#define WIFI_PASSWORD_1 "your-wifi-password"

// Network 2: your phone hotspot, the fallback for the defense venue.
// Leave the SSID empty ("") to use only network 1.
#define WIFI_SSID_2 ""
#define WIFI_PASSWORD_2 ""

// Network 3: another phone hotspot. Leave the SSID empty ("") to skip it.
#define WIFI_SSID_3 ""
#define WIFI_PASSWORD_3 ""

// https://<server>.onrender.com, or http://<laptop-ip>:8787 for local development.
// No trailing slash.
#define API_URL "https://your-server.onrender.com"

// Same value as the server's DEVICE_KEY.
#define DEVICE_KEY "same-value-as-the-server-DEVICE_KEY"
