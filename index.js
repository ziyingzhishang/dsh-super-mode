/**
 * Host half of the dsh-super-mode bundle.
 *
 * dsh-client-modules scans dsh.client metadata only on active package-root
 * Loader entries. cordis.patch.yml activates this package root so that
 * client.js joins the Web boot manifest. This plugin intentionally does nothing.
 */
export function apply() {}
