import { useQuery } from "@tanstack/react-query";
import { getEdgeFunction } from "@/lib/public-api";
import type { Vendor } from "@/data/vendor-events";

export type StatusSeverity =
  | "critical"
  | "major"
  | "minor"
  | "maintenance"
  | "unknown";

export interface VendorStatusEvent {
  id: string;
  title: string;
  /** ISO 8601 timestamp */
  updatedAt: string;
  summary: string | null;
  url: string | null;
  severity: StatusSeverity;
}

export interface VendorStatusResponse {
  vendor: Vendor;
  supported: boolean;
  fetchedAt: string;
  events: VendorStatusEvent[];
  publicUrl?: string;
  message?: string;
  error?: string;
}

export function useVendorStatus(vendor: Vendor) {
  return useQuery<VendorStatusResponse>({
    queryKey: ["vendor-status", vendor],
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchInterval: false,
    retry: 1,
    retryDelay: 3000,
    queryFn: () => getEdgeFunction<VendorStatusResponse>("fetch-vendor-status", { vendor }),
  });
}
