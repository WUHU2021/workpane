export const EMBEDDED_ASSET_LIMIT = 24
export const assetIdentifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const embeddedAssetIds = (markup) =>
  [
    ...new Set(
      [...markup.matchAll(/data-wp-asset="([0-9a-f-]{36})"/g)]
        .map((match) => match[1])
        .filter((id) => assetIdentifier.test(id)),
    ),
  ].slice(0, EMBEDDED_ASSET_LIMIT)
