import { beforeEach } from 'vitest';
import { clearCatalogReadCache } from '../../src/lib/qortal.js';

// Catalog reads are memoized for one page view; every test is a new page view.
beforeEach(() => clearCatalogReadCache());
