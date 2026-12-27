/**
 * Custom thin-stroke SVG icon set — strictly zero emojis.
 * Craft aesthetic inspired by Thai woodcut & boutique editorial iconography.
 */
export function iconSvg(name: string, size = 18): string {
  const attrs = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  switch (name) {
    case 'mortar':
    case 'somtam_thai':
    case 'somtam_puplara':
    case 'tam_taeng':
    case 'tam_sua':
    case 'laab_moo':
      return `<svg ${attrs}><path d="M5 11h14l-1.5 6a4 4 0 0 1-3.9 3H10.4a4 4 0 0 1-3.9-3L5 11Z"/><path d="M13 11 18.5 3.5"/><path d="M9 20h6"/><path d="M8.5 11c.6-1.5 1.8-2 3-2"/></svg>`;
    case 'grill':
    case 'kai_yang':
    case 'kho_mu_yang':
    case 'sua_rong_hai':
    case 'luk_chin':
      return `<svg ${attrs}><path d="M6 19 18 5"/><path d="M8.5 10.5c1.5-2.8 4.4-4 6.5-2.2 1.8 1.5 1 4.8-1.4 6.5-2.3 1.6-4.8 1.1-5.8-.7"/><path d="M5 20l2-2"/></svg>`;
    case 'steamer':
    case 'khao_niao':
    case 'tom_saep':
      return `<svg ${attrs}><path d="M6 11h12v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-7Z"/><path d="M5 11c0-2.5 3-4.5 7-4.5s7 2 7 4.5"/><path d="M9 15h6"/><path d="M10 3.5c0 1 .7 1.5.7 2.2"/><path d="M14 3c0 1 .7 1.5.7 2.2"/></svg>`;
    case 'book':
      return `<svg ${attrs}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5v-12Z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20"/><path d="M9 7.5h7M9 11h5"/></svg>`;
    case 'coin':
      return `<svg ${attrs}><circle cx="12" cy="12" r="8.5"/><path d="M10.5 7.5h2.2a2 2 0 0 1 0 4h-2.2m0 0h2.6a2.1 2.1 0 0 1 0 4.2h-2.6m1.5-9.7v11.5"/></svg>`;
    case 'sun':
      return `<svg ${attrs}><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg>`;
    case 'moon':
      return `<svg ${attrs}><path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.4 6.4 0 0 0 10 10Z"/></svg>`;
    case 'star':
      return `<svg ${attrs}><path d="m12 3.5 2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.5l-5.1 2.7.97-5.68L3.75 9.5l5.7-.83L12 3.5Z"/></svg>`;
    case 'table':
      return `<svg ${attrs}><path d="M3 10h18"/><path d="M5 10v9M19 10v9"/><path d="M4 14h16"/><path d="M7.5 10V7.5h9V10"/></svg>`;
    case 'cushion':
      return `<svg ${attrs}><rect x="4" y="10" width="16" height="5.5" rx="2"/><path d="M7 15.5V19M17 15.5V19"/><path d="M6.5 10V7.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2V10"/></svg>`;
    case 'cooler':
      return `<svg ${attrs}><path d="M6.5 7.5h11l-.8 12a2 2 0 0 1-2 1.8H9.3a2 2 0 0 1-2-1.8l-.8-12Z"/><path d="M5.5 7.5a6.5 4 0 0 1 13 0Z"/><path d="M12 13v2.5M10.5 15.5h3"/></svg>`;
    case 'fan':
      return `<svg ${attrs}><circle cx="12" cy="9.5" r="5.5"/><circle cx="12" cy="9.5" r="1.4"/><path d="M12 4v4M16.8 12.2l-3.4-2M7.2 12.2l3.4-2"/><path d="M12 15v5.5M8.5 20.5h7"/></svg>`;
    case 'prep':
      return `<svg ${attrs}><rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M4 10h16"/><path d="M7 15v5M17 15v5"/></svg>`;
    case 'lantern':
      return `<svg ${attrs}><path d="M12 2v3"/><path d="M8.5 7.5h7"/><path d="M8.5 17.5h7"/><rect x="7" y="7.5" width="10" height="10" rx="4.5"/><path d="M12 17.5v3.5"/></svg>`;
    case 'sign':
      return `<svg ${attrs}><path d="M4 6h16v9H4z"/><path d="M8 6V3.5M16 6V3.5"/><path d="M8 10.5h8"/></svg>`;
    case 'staff':
      return `<svg ${attrs}><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`;
    case 'upgrade':
      return `<svg ${attrs}><path d="M4 20h16"/><path d="M7 15v-5m5 5V5m5 10V8"/><path d="m9.5 7.5 2.5-2.5 2.5 2.5"/></svg>`;
    case 'camera':
      return `<svg ${attrs}><path d="M4 8h3l1.8-2.5h6.4L17 8h3v11H4V8Z"/><circle cx="12" cy="13.5" r="3.2"/></svg>`;
    case 'volume':
      return `<svg ${attrs}><path d="M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5Z"/><path d="M16.5 9.2a4.5 4.5 0 0 1 0 5.6"/><path d="M19 6.8a8 8 0 0 1 0 10.4"/></svg>`;
    case 'mute':
      return `<svg ${attrs}><path d="M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5Z"/><path d="m16.5 9.5 4.5 5M21 9.5l-4.5 5"/></svg>`;
    case 'check':
      return `<svg ${attrs}><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
    case 'close':
      return `<svg ${attrs}><path d="m6 6 12 12M18 6 6 18"/></svg>`;
    case 'bell':
      return `<svg ${attrs}><path d="M6 17h12"/><path d="M8 17v-4a4 4 0 0 1 8 0v4"/><path d="M12 6.5V5"/><path d="M10.5 19.5a1.5 1.5 0 0 0 3 0"/></svg>`;
    case 'tray':
      return `<svg ${attrs}><path d="M3 16h18"/><path d="M5 16a7 7 0 0 1 14 0"/><path d="M12 9V7.5"/><path d="M4.5 18.5h15"/></svg>`;
    case 'arrow-left':
      return `<svg ${attrs}><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg>`;
    case 'menu':
      return `<svg ${attrs}><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
    case 'settings':
      return `<svg ${attrs}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.82 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.69 0-1.25.4-1.51 1Z"/></svg>`;
    case 'radio':
      return `<svg ${attrs}><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8 16 3"/><circle cx="9" cy="14" r="2.5"/><path d="M15 12h3M15 16h3"/></svg>`;
    case 'flame':
      return `<svg ${attrs}><path d="M12 3c2.5 3 5 5.5 5 9a5 5 0 1 1-10 0c0-1.6.7-3.1 1.8-4.4.1 1.2.8 2 1.8 2.2-.3-2.2.2-4.6 1.4-6.8Z"/></svg>`;
    case 'rain':
      return `<svg ${attrs}><path d="M6.5 14a4 4 0 0 1 .4-7.9A5.5 5.5 0 0 1 17.6 7a3.5 3.5 0 0 1-.1 7H6.5Z"/><path d="M8.5 17.5 7.5 20M12.5 17.5 11.5 20M16.5 17.5 15.5 20"/></svg>`;
    case 'quest':
      return `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="m14.8 9.2-1.8 4.8-4.8 1.8 1.8-4.8 4.8-1.8Z"/></svg>`;
    case 'leaf':
      return `<svg ${attrs}><path d="M5 19c2-7 7-12 14-14-1 7-6 12-14 14Z"/><path d="M5 19 13 11"/></svg>`;
    case 'trophy':
      return `<svg ${attrs}><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v5M8.5 19h7"/></svg>`;
    case 'fullscreen':
      return `<svg ${attrs}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`;
    case 'exit-fullscreen':
      return `<svg ${attrs}><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>`;
    case 'install':
      return `<svg ${attrs}><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;
    case 'trash':
      return `<svg ${attrs}><path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7 7.5 19.5a2 2 0 0 0 2 1.8h5a2 2 0 0 0 2-1.8L17.5 7"/><path d="M10 11v6M14 11v6"/></svg>`;
    case 'shelf':
      return `<svg ${attrs}><path d="M3 15h18"/><path d="M5 15v4M19 15v4"/><path d="M6.5 15a5.5 5.5 0 0 1 11 0"/><path d="M12 7v2.5"/></svg>`;
    default:
      return `<svg ${attrs}><circle cx="12" cy="12" r="6"/></svg>`;
  }
}
