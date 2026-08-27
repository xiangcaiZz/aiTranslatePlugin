export function extensionUrl(extensionId, pathname) {
  return `chrome-extension://${extensionId}/${pathname}`;
}
