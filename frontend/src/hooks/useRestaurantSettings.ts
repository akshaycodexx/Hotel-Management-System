import { useState, useEffect } from "react";
import { getPublicSettings, type PublicSettings } from "../api/settingsApi";
import { useCurrentUser } from "../store/hooks";

let cachedTenantId: string | null = null;
let cachedSettings: PublicSettings | null = null;
const listeners = new Set<(settings: PublicSettings) => void>();

export function clearRestaurantSettingsCache(): void {
  cachedTenantId = null;
  cachedSettings = null;
}

export function useRestaurantSettings() {
  const user = useCurrentUser();
  const currentTenantId = user?.tenant_id || "default";

  // Invalidate cache if user switched to another tenant (or impersonated)
  if (cachedTenantId !== currentTenantId) {
    cachedTenantId = currentTenantId;
    cachedSettings = null;
  }

  const [settings, setSettings] = useState<PublicSettings | null>(cachedSettings);
  const [isLoading, setIsLoading] = useState(!cachedSettings);

  useEffect(() => {
    let isMounted = true;

    const updateState = (newSettings: PublicSettings) => {
      if (isMounted) {
        setSettings(newSettings);
        setIsLoading(false);
      }
    };

    listeners.add(updateState);

    getPublicSettings()
      .then((data) => {
        cachedSettings = data;
        listeners.forEach((listener) => listener(data));
      })
      .catch((err) => {
        console.warn("Failed to fetch public settings:", err);
        if (!cachedSettings) {
          const fallback: PublicSettings = {
            restaurant_name: user?.tenant_name || "Restaurant",
            restaurant_address: "",
            restaurant_phone: "",
            restaurant_gst: "",
            tax_rate: 5,
            currency_symbol: "₹",
          };
          cachedSettings = fallback;
          listeners.forEach((listener) => listener(fallback));
        }
      });

    return () => {
      isMounted = false;
      listeners.delete(updateState);
    };
  }, [currentTenantId]);

  const activeName = user?.tenant_name || settings?.restaurant_name || "Restaurant";

  return {
    settings,
    restaurantName: activeName,
    restaurantAddress: settings?.restaurant_address || "",
    restaurantPhone: settings?.restaurant_phone || "",
    restaurantGST: settings?.restaurant_gst || "",
    taxRate: settings?.tax_rate ?? 5,
    isLoading,
    refreshSettings: async () => {
      try {
        const data = await getPublicSettings();
        cachedSettings = data;
        listeners.forEach((listener) => listener(data));
      } catch (err) {
        console.warn("Refresh settings failed", err);
      }
    },
  };
}
