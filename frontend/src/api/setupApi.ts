// src/api/setupApi.ts
import axios from "axios";
import { API_BASE_URL } from "../utils/constants";

const API_BASE = API_BASE_URL;

export interface SetupStatus {
  is_configured: boolean;
  is_connected: boolean;
  config_type: "msaccess" | "sqlserver" | null;
  error: string | null;
}

export interface ConfigureResult {
  configured: boolean;
  type: string;
  users_found: number;
}

/** Check if Busy DB is configured and connected. */
export async function getSetupStatus(): Promise<SetupStatus> {
  const response = await axios.get(`${API_BASE}/setup/status`);
  return response.data?.data ?? {
    is_configured: false,
    is_connected: false,
    config_type: null,
    error: "Unknown",
  };
}

/** Save Busy DB configuration. */
export async function configureBusy(config: {
  type: "msaccess" | "sqlserver";
  path?: string;
  password?: string;
  server?: string;
  port?: string;
  instance?: string;
  database?: string;
  username?: string;
}): Promise<ConfigureResult> {
  const response = await axios.post(`${API_BASE}/setup/configure`, config);
  return response.data?.data;
}