import { createContext } from 'react';
import type { DownloadProject } from '../types';

/** What blocks inside an article need to know about the site around them. */
export interface SiteContextValue {
  siteName: string;
  /** Offer to read posts aloud with a voice of the visitor's device. */
  readAloud: boolean;
  loadDownloads: () => Promise<DownloadProject[]>;
}

export const SiteContext = createContext<SiteContextValue>({ siteName: '', readAloud: false, loadDownloads: async () => [] });
