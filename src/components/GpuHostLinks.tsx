'use client';

import { useEffect } from 'react';

const builder = process.env.NEXT_PUBLIC_CBGPU_BUILDER_URL, minecraft = process.env.NEXT_PUBLIC_CBGPU_MINECRAFT_URL;

/**
 * The GPU computer's subdomains serve only their own pages, so "/" there is the booking page or Minecraft itself.
 * Links to anything else must leave for the main site with a full page load.
 */
export default function GpuHostLinks() {
  useEffect(() => {
    const hosts = [builder, minecraft].flatMap(url => url && URL.canParse(url) ? [new URL(url).hostname] : []);
    if (!hosts.includes(location.hostname)) return;
    const leave = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.origin !== location.origin || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const path = anchor.pathname;
      if (anchor.hash && path === location.pathname || /^\/(?:pc|auth|api)(?:\/|$)/.test(path)) return;
      const owner = path === '/minecraft' ? minecraft : 'https://cbgpu.com';
      if (!owner || new URL(owner).hostname === location.hostname) return;
      event.preventDefault();
      location.assign(new URL(owner).origin + path + anchor.search);
    };
    document.addEventListener('click', leave, true);
    return () => document.removeEventListener('click', leave, true);
  }, []);
  return null;
}
