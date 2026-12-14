/**
 * The fixed time stored for every file in the ZIP archives that QMS writes.
 *
 * ZIP stores local calendar fields, not an instant, and cannot store a year
 * before 1980. The time is therefore given in local fields: 1980-01-01T00:00Z
 * is still 1979 in the Americas, where ZIP creation failed with "date not in
 * range 1980-2099". Local fields also give identical bytes in every timezone.
 */
// A function, because the computer's timezone can change while the app is open.
export const zipFileTime = () => new Date(1980, 0, 1, 0, 0, 0);
