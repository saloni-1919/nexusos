export type AppSurface = "full" | "admin" | "customer";

const configuredSurface = import.meta.env.VITE_APP_SURFACE as string | undefined;

export const appSurface: AppSurface =
  configuredSurface === "admin" || configuredSurface === "customer"
    ? configuredSurface
    : "full";

export const isAdminSurface = appSurface === "admin";
export const isCustomerSurface = appSurface === "customer";
export const surfaceHome = isAdminSurface ? "/admin" : isCustomerSurface ? "/dashboard" : "/";
