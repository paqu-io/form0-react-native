<p align="center">
  <img
    src=".github/assets/form0-icon.svg"
    alt="form0 icon"
    width="100"
  />
</p>

<h1 align="center">form0-react-native</h1>

<p align="center">
  React Native bindings and customizable native field renderers for iOS and Android.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/form0-react-native"><img alt="npm version" src="https://img.shields.io/npm/v/form0-react-native"></a>
  <a href="https://www.npmjs.com/package/form0-react-native"><img alt="npm downloads" src="https://img.shields.io/npm/dm/form0-react-native"></a>
  <a href="https://github.com/paqu-io/form0-react-native/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/paqu-io/form0-react-native/actions/workflows/ci.yml/badge.svg"></a>
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/npm/l/form0-react-native"></a>
  <a href="https://docs.form0.dev"><img alt="Documentation" src="https://img.shields.io/badge/docs-docs.form0.dev-2563eb"></a>
  <a href="https://form0.dev"><img alt="Website" src="https://img.shields.io/badge/site-form0.dev-0f172a"></a>
  <img alt="npm last update" src="https://img.shields.io/npm/last-update/form0-react-native">
  <a href="https://socket.dev/npm/package/form0-react-native"><img alt="Socket" src="https://socket.dev/api/badge/npm/package/form0-react-native"></a>
</p>

> [!NOTE]
> form0 is in active development and is available to use today. Its schema format and core
> concepts are stable in practice, but releases before 1.0 may include breaking changes. Pin your
> versions and review the release notes when upgrading. A formally stable release is coming.

`form0-react-native` is the React Native UI layer for the [form0 ecosystem](https://form0.dev). It
combines `form0-core` with platform-native field renderers for iOS and Android while allowing an
application to provide its own components, theme, media handling, and image resolution.

## 🚀 Start with the CLI

For a new project, install [`form0-cli`](https://www.npmjs.com/package/form0-cli) and follow the
[quickstart](https://docs.form0.dev/getting-started/quickstart). Choose the mobile application
option to start from the maintained Expo template.

Install `form0-react-native` directly when integrating it into an existing React Native project.

## 📦 Installation

```bash
npm install form0-react-native
```

Install compatible versions of the package's React Native peer dependencies. In an Expo project,
use `npx expo install` so Expo selects compatible native versions:

```bash
npx expo install @shopify/react-native-skia react-native-svg react-native-safe-area-context
```

Skia (2.6 or newer) draws the building plans. It has a native part, so build your app again after
installing it.

## ⚡ Quick example

```jsx
import { FormRenderer } from 'form0-react-native';

const schema = {
  form: {
    name: 'Inspection',
    status_field: null,
    elements: [
      {
        type: 'TextField',
        key: 'site_name',
        data_name: 'site_name',
        label: 'Site name',
        display: 'default',
        description: null,
        description_mode: null,
        required: true,
        required_conditions: null,
        visible: true,
        visible_conditions: null,
        read_only: false,
        read_only_conditions: null,
        default_value: null,
        pattern: null,
        pattern_description: null,
        supporting_image: false,
        supporting_image_path: null,
        supporting_image_display: null,
      },
    ],
  },
};

export function InspectionForm() {
  return (
    <FormRenderer
      schema={schema}
      engineOptions={{ events: { recordKind: 'new' } }}
      onSubmit={(record) => console.log(record)}
    />
  );
}
```

`recordKind` says whether the record is new or already exists. It's the one engine option
`FormRenderer` always needs.

## 🧩 What it does

- **Save records.** `onSubmit` gets the finished record when everything in it is valid. If saving
  fails, throw the error, and the answers stay in the form.
  [Values and saving](https://docs.form0.dev/bindings/values-saving) also shows drafts.
- **Take photos and videos.** The package has no camera of its own: pass a `mediaPicker`, for
  example with `expo-image-picker`. Without one, the fields show a placeholder.
  [Photo and video fields](https://docs.form0.dev/bindings/react-native/built-in-renderers#photo-and-video-fields)
- **Use your own components.** Pass `renderers={{ PhotoField: MyPhotoField }}` to replace the
  component of a field type.
  [Custom field renderers](https://docs.form0.dev/bindings/react-native/custom-renderers)
- **Match your app.** Set the colors, the fonts and where images come from.
  [Themes, fonts, and images](https://docs.form0.dev/bindings/react-native/themes-assets)
- **Give the form your own functions**, and hear about calculations that go wrong.
  [Engine options and diagnostics](https://docs.form0.dev/bindings/engine-options)
- **Send events** to the form from your own buttons, and know when one fails.
  [Events in your application](https://docs.form0.dev/bindings/events)
- **Draw building plans.** For the 3D view, also pass a component such as `GLView` from `expo-gl`.
  [Building plans in React Native](https://docs.form0.dev/bindings/react-native/building-plans)

`FormLinkField` isn't supported yet and shows a placeholder.

## ✅ Requirements

- Node.js 22 or newer
- React 19
- React Native 0.79 or newer
- Compatible `react-native-svg` and `@shopify/react-native-skia`, and the
  optional safe-area dependency

See the
[React parity tracker](https://github.com/paqu-io/form0-react-native/blob/main/FORM0_REACT_PARITY.md)
for current renderer coverage and planned work.

## 📚 Documentation

- [Quickstart](https://docs.form0.dev/getting-started/quickstart)
- [Bindings overview](https://docs.form0.dev/bindings/overview)
- [Install and render with React Native](https://docs.form0.dev/bindings/react-native/install-render)
- [FormRenderer](https://docs.form0.dev/bindings/react-native/form-renderer)
- [Custom field renderers](https://docs.form0.dev/bindings/react-native/custom-renderers)
- [Mobile integration](https://docs.form0.dev/bindings/react-native/mobile-integration)
- [React Native API reference](https://docs.form0.dev/bindings/react-native/api-reference)
- [Expo mobile starter](https://github.com/paqu-io/form0-mobile-tmpl-react-native-expo)

## 🔒 Security

Schema expressions are evaluated by `form0-core`. Only use schemas from trusted authors and review
the [form0-core security policy](https://github.com/paqu-io/form0-core/blob/main/SECURITY.md).
Report vulnerabilities according to this repository's [security policy](./SECURITY.md).

## 🤝 Support and contributing

See [SUPPORT.md](https://github.com/paqu-io/form0-react-native/blob/main/SUPPORT.md) for help and
[CONTRIBUTING.md](https://github.com/paqu-io/form0-react-native/blob/main/CONTRIBUTING.md) to contribute.

If you find form0 ecosystem useful, a ⭐ on GitHub or a mention
in your project would be greatly appreciated.
It helps others discover the project!

## 📄 License

[MIT](./LICENSE)
