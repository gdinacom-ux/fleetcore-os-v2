import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useFleetStore } from '../store/useFleetStore';
import type { PublicTenantBranding, TenantBranding } from '../types/fleet';

const DEFAULT_BRANDING: TenantBranding = {
  brandName: 'FleetCore OS',
  logoUrl: null,
  faviconUrl: null,
  primaryColor: '#0f172a',
  secondaryColor: '#2563eb',
  customDomain: null,
};

function normalizeHex(color: string | undefined | null, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function getAccessibleForeground(hexColor: string): '#ffffff' | '#0f172a' {
  const hex = normalizeHex(hexColor, '#0f172a').slice(1);
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.48 ? '#0f172a' : '#ffffff';
}

interface TenantThemeContextValue {
  branding: TenantBranding;
  publicTenants: PublicTenantBranding[];
  selectedPublicTenant: PublicTenantBranding | null;
  selectPublicTenantBySlug: (slug: string | null) => void;
  refreshPublicTenants: () => Promise<void>;
  setLivePreviewBranding: (patch: Partial<TenantBranding> | null) => void;
  primaryForeground: '#ffffff' | '#0f172a';
  secondaryForeground: '#ffffff' | '#0f172a';
}

const TenantThemeContext = createContext<TenantThemeContextValue | null>(null);

export const TenantThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const tenant = useFleetStore((s) => s.tenant);
  const [publicTenants, setPublicTenants] = useState<PublicTenantBranding[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('tenant');
  });
  const [livePreview, setLivePreview] = useState<Partial<TenantBranding> | null>(null);

  const refreshPublicTenants = useCallback(async () => {
    try {
      const res = await fetch('/api/public/tenants');
      const json = (await res.json()) as { success?: boolean; data?: PublicTenantBranding[] };
      if (res.ok && json.success && Array.isArray(json.data)) {
        setPublicTenants(json.data);
      }
    } catch {
      // Mantiene tema por defecto si el backend aún está iniciando
    }
  }, []);

  useEffect(() => {
    void refreshPublicTenants();
  }, [refreshPublicTenants]);

  const selectedPublicTenant = useMemo(() => {
    if (!publicTenants.length) return null;
    if (selectedSlug) {
      const bySlug = publicTenants.find((t) => t.slug === selectedSlug);
      if (bySlug) return bySlug;
    }
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.toLowerCase();
      const byDomain = publicTenants.find((t) => t.customDomain?.toLowerCase() === host);
      if (byDomain) return byDomain;
    }
    if (selectedSlug === '__platform__') return null;
    return publicTenants[0] ?? null;
  }, [publicTenants, selectedSlug]);

  const branding = useMemo<TenantBranding>(() => {
    const base: TenantBranding = tenant
      ? {
          brandName: tenant.brandName || tenant.shortName || DEFAULT_BRANDING.brandName,
          logoUrl: tenant.logoUrl ?? null,
          faviconUrl: tenant.faviconUrl ?? null,
          primaryColor: normalizeHex(tenant.primaryColor, DEFAULT_BRANDING.primaryColor),
          secondaryColor: normalizeHex(tenant.secondaryColor, DEFAULT_BRANDING.secondaryColor),
          customDomain: tenant.customDomain ?? null,
        }
      : selectedPublicTenant
        ? {
            brandName: selectedPublicTenant.brandName,
            logoUrl: selectedPublicTenant.logoUrl ?? null,
            faviconUrl: selectedPublicTenant.faviconUrl ?? null,
            primaryColor: normalizeHex(selectedPublicTenant.primaryColor, DEFAULT_BRANDING.primaryColor),
            secondaryColor: normalizeHex(selectedPublicTenant.secondaryColor, DEFAULT_BRANDING.secondaryColor),
            customDomain: selectedPublicTenant.customDomain ?? null,
          }
        : DEFAULT_BRANDING;

    if (!livePreview) return base;

    return {
      ...base,
      ...livePreview,
      primaryColor: normalizeHex(livePreview.primaryColor ?? base.primaryColor, base.primaryColor),
      secondaryColor: normalizeHex(livePreview.secondaryColor ?? base.secondaryColor, base.secondaryColor),
    };
  }, [tenant, selectedPublicTenant, livePreview]);

  const primaryForeground = useMemo(() => getAccessibleForeground(branding.primaryColor), [branding.primaryColor]);
  const secondaryForeground = useMemo(() => getAccessibleForeground(branding.secondaryColor), [branding.secondaryColor]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--primary-color', branding.primaryColor);
    root.style.setProperty('--secondary-color', branding.secondaryColor);
    root.style.setProperty('--primary-foreground', primaryForeground);
    root.style.setProperty('--secondary-foreground', secondaryForeground);

    document.title = branding.brandName
      ? `${branding.brandName} · Gestión y Control de Flotas`
      : 'FleetCore OS · Gestión y Control de Flotas';

    if (branding.faviconUrl) {
      let iconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!iconEl) {
        iconEl = document.createElement('link');
        iconEl.rel = 'icon';
        document.head.appendChild(iconEl);
      }
      iconEl.href = branding.faviconUrl;
    }
  }, [branding, primaryForeground, secondaryForeground]);

  const selectPublicTenantBySlug = useCallback((slug: string | null) => {
    setSelectedSlug(slug ?? '__platform__');
  }, []);

  const value = useMemo<TenantThemeContextValue>(
    () => ({
      branding,
      publicTenants,
      selectedPublicTenant,
      selectPublicTenantBySlug,
      refreshPublicTenants,
      setLivePreviewBranding: setLivePreview,
      primaryForeground,
      secondaryForeground,
    }),
    [
      branding,
      publicTenants,
      selectedPublicTenant,
      selectPublicTenantBySlug,
      refreshPublicTenants,
      primaryForeground,
      secondaryForeground,
    ],
  );

  return <TenantThemeContext.Provider value={value}>{children}</TenantThemeContext.Provider>;
};

export function useTenantTheme(): TenantThemeContextValue {
  const ctx = useContext(TenantThemeContext);
  if (!ctx) {
    throw new Error('useTenantTheme debe utilizarse dentro de <TenantThemeProvider>.');
  }
  return ctx;
}
