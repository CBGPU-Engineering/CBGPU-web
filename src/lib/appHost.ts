// Published apps live at app-<id>.<CBGPU_APPS_DOMAIN>: one label, so a normal wildcard certificate covers it.
export function appIdForHost(host: string, domain: string | undefined): string | null {
  if (!domain || !host.endsWith('.' + domain)) return null;
  return host.slice(0, -domain.length - 1).match(/^app-([a-f0-9]{16})$/)?.[1] ?? null;
}

export function appUrl(id: string, domain: string | undefined): string | null {
  return domain ? `https://app-${id}.${domain}` : null;
}
