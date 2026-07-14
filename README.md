This project was bootstrapped with [Create Contentful App](https://github.com/contentful/create-contentful-app).

## How to use

Execute create-contentful-app with npm, npx or yarn to bootstrap the example:

```bash
# npx
npx create-contentful-app --example vite-react

# npm
npm init contentful-app --example vite-react

# Yarn
yarn create contentful-app --example vite-react
```

## Available Scripts

In the project directory, you can run:

#### `npm start`

Creates or updates your app definition in Contentful, and runs the app in development mode.
Open your app to view it in the browser.

The page will reload if you make edits.
You will also see any lint errors in the console.

#### `npm run build`

Builds the app for production to the `dist` folder.
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.
Your app is ready to be deployed!

#### `npm run upload`

Uploads the `dist` folder to Contentful and creates a bundle that is automatically activated.
The command guides you through the deployment process and asks for all required arguments.
Read [here](https://www.contentful.com/developers/docs/extensibility/app-framework/create-contentful-app/#deploy-with-contentful) for more information about the deployment process.

#### `npm run upload-ci`

Similar to `npm run upload` it will upload your app to contentful and activate it. The only difference is  
that with this command all required arguments are read from the environment variables, for example when you add
the upload command to your CI pipeline.

For this command to work, the following environment variables must be set:

- `CONTENTFUL_ORG_ID` - The ID of your organization
- `CONTENTFUL_APP_DEF_ID` - The ID of the app to which to add the bundle
- `CONTENTFUL_ACCESS_TOKEN` - A personal [access token](https://www.contentful.com/developers/docs/references/content-management-api/#/reference/personal-access-tokens)

## Libraries to use

To make your app look and feel like Contentful use the following libraries:

- [Forma 36](https://f36.contentful.com/) – Contentful's design system
- [Contentful Field Editors](https://www.contentful.com/developers/docs/extensibility/field-editors/) – Contentful's field editor React components

## Using the `contentful-management` SDK

In the default create contentful app output, a contentful management client is
passed into each location. This can be used to interact with Contentful's
management API. For example

```js
// Use the client
cma.locale.getMany({}).then((locales) => console.log(locales));
```

Visit the [`contentful-management` documentation](https://www.contentful.com/developers/docs/extensibility/app-framework/sdk/#using-the-contentful-management-library)
to find out more.

## Learn More

[Read more](https://www.contentful.com/developers/docs/extensibility/app-framework/create-contentful-app/) and check out the video on how to use the CLI.

## App Structure

Strata is organized **feature-first**. Contentful location entry points are thin
and delegate into feature modules; anything reusable across features lives in
`src/components`. The app shell is itself a feature (`src/features/shell`),
decomposed into concern-based sub-features.

```
strata/
├── docs/
│   └── ROADMAP.md               # Feature backlog — build out one by one
├── dist/                        # Production build output
├── src/
│   ├── index.tsx                # Entry point: SDK provider + GlobalStyles
│   ├── App.tsx                  # Dispatcher: renders the component for the active location
│   ├── components/              # Reusable, feature-agnostic UI (used across features)
│   │   ├── LocalhostWarning.tsx
│   │   └── StrataMark.tsx        #   brand mark + lockup
│   ├── locations/               # Contentful location entry points (thin; delegate to features)
│   │   ├── Sidebar.tsx           #   4a — entry sidebar widget
│   │   ├── Dialog.tsx            #   4b — command-center dialog
│   │   ├── Page.tsx / Home.tsx   #   4c — both render the shell's <StrataPage>
│   │   ├── ConfigScreen.tsx · Field.tsx · EntryEditor.tsx
│   │   └── *.spec.tsx            #   co-located tests
│   └── features/                # Feature modules (one folder per feature)
│       └── shell/               # The app shell: chrome, palette, navigation, scope
│           ├── index.ts         #   PUBLIC API barrel — import the shell from here
│           ├── types.ts         #   shared shell types (ShellScope, CommandItem, ViewDef…)
│           ├── constants.ts     #   app/shell constants
│           ├── context/         #   shell-wide state (scope + selection slot + notify)
│           ├── hooks/           #   general shell hooks (useStrataStubData)
│           ├── data/            #   stub/demo data layer (REMOVABLE)
│           ├── palette/         #   sub-feature: ⌘K command palette + command registry
│           ├── navigation/      #   sub-feature: rail + routed views/
│           ├── scope/           #   sub-feature: scope chip + escalation serialization
│           └── page/            #   sub-feature: the assembled full-page shell (StrataPage)
├── test/                        # Shared test mocks (mockSdk, mockCma)
├── index.html
├── package.json · tsconfig.json · vite.config.ts
└── README.md
```

### Conventions

- **Locations are thin.** A file in `src/locations` detects its Contentful location
  and renders a feature; it holds no feature logic of its own.
- **Import features through their barrel.** Consumers do
  `import { StrataPage, Palette } from '../features/shell'` — never reach into a
  sub-feature path (`features/shell/palette/…`). The barrel (`index.ts`) is the
  feature's public API; internals can move freely behind it.
- **`src/components` is feature-agnostic.** Only genuinely reusable, dependency-light
  UI goes here (it must not import from `features/`). Feature-specific views stay in
  the feature (e.g. `shell/navigation/views`).
- **General hooks live at the feature root** (`shell/hooks`); sub-feature-specific
  code stays inside its sub-feature folder.
- **New features** follow the same shape: `src/features/<name>/` with an `index.ts`
  barrel and concern-based sub-folders. See `docs/ROADMAP.md` for the planned features —
  each roadmap phase becomes a feature module.
