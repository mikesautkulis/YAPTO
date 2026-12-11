export const DISABLED_HMR_TRANSPORT_PATTERN =
  /const transport = normalizeModuleRunnerTransport\([\s\S]*?let willUnload = false;/;

export const SYNCHRONOUS_NOOP_TRANSPORT =
  'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });\nlet willUnload = false;';

/**
 * Replaces Vite's default WebSocket transport with a synchronous no-op transport when
 * DISABLE_HMR=true so initial module calls to `import.meta.hot.send(...)` (such as
 * `vite-plugin-pwa`'s `vite-pwa-plugin:dev-ready`) resolve with `isConnected === true`
 * immediately instead of rejecting with `SendBeforeConnectError`.
 */
export function patchDisabledHmrViteClient(code: string): string {
  return code.replace(DISABLED_HMR_TRANSPORT_PATTERN, SYNCHRONOUS_NOOP_TRANSPORT);
}
