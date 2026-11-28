import { apiGet, apiPost, apiPatch } from "./axios";

export interface PublicSettings {
  restaurant_name: string;
  restaurant_address: string;
  restaurant_phone: string;
  restaurant_gst: string;
  tax_rate: number;
  currency_symbol: string;
  upi_id?: string;
  upi_payee_name?: string;
}

export const getPublicSettings = async (): Promise<PublicSettings> => {
  const response = await apiGet<PublicSettings>("/settings/public");
  return response.data;
};

