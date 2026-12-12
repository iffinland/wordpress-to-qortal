import { Menu, type MenuItemConstructorOptions } from 'electron';

/**
 * macOS has one menu bar for the whole app and no menus inside windows. The
 * Edit menu is also what makes Cmd+C and Cmd+V work in text fields. `extra`
 * adds a menu for the window that is open now, e.g. the WordPress sign-in.
 */
export function macMenuTemplate(extra: MenuItemConstructorOptions[] = []): MenuItemConstructorOptions[] {
  return [{ role: 'appMenu' }, { role: 'editMenu' }, ...extra, { role: 'windowMenu' }];
}

export function installMacMenu(extra: MenuItemConstructorOptions[] = []): void {
  if (process.platform !== 'darwin') return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(macMenuTemplate(extra)));
}
