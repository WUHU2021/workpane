# Localization

[简体中文](zh-CN/LOCALIZATION.md)

The interface reads JSON catalogs under `web/locales/` through `web/i18n.js`. Settings saves the language per browser. Workpane currently ships in Simplified Chinese and English, defaults to Simplified Chinese, and reloads Settings when the language changes. User content, filenames, and authored Experience data retain their original language.

To add a locale, copy a catalog and register the locale code, catalog, and display name in `web/i18n.js`. Give each new message a stable semantic key and call `t(key, ...values)`. Keep the same numbered arguments, such as `{0}`, in every locale and order them as the sentence requires. Use the active locale for `Intl` formatting while preserving the device or field time zone.

For new screens, translate visible controls, accessibility names, status and error messages. Add a counterpart to new documentation, use same-language destinations for internal links, and add a language switch to the matching counterpart. Run `npm run build` and `npm test`, and exercise both directions in Settings.
