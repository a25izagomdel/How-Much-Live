const path = require('node:path');
const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

const iconPath = path.resolve(__dirname, 'assets', 'icon');

module.exports = {
  packagerConfig: {
    asar: true,
    executableName: 'how-much',
    icon: iconPath,
    name: 'HowMuch',
    appBundleId: 'cat.inspedralbes.howmuch',
  },
  rebuildConfig: {},
  makers: [
    ...(process.platform === 'win32'
      ? [
          {
            name: '@electron-forge/maker-squirrel',
            config: {
              name: 'HowMuch',
              setupIcon: path.resolve(__dirname, 'assets', 'icon.ico'),
              // Signing is intentionally not configured here. Provide Windows
              // certificate secrets in CI and wire them here when available.
            },
          },
        ]
      : []),
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'linux', 'win32'],
    },
    ...(process.platform === 'linux'
      ? [
          {
            name: '@electron-forge/maker-deb',
            config: {
              options: {
                // Electron Packager genera el binari amb executableName
                // ('how-much'), per electron-installer-debian deriva 'bin' de
                // package.json.name ('how-much-electron') i no el troba.
                bin: 'how-much',
                icon: path.resolve(__dirname, 'assets', 'icon.png'),
                maintainer: 'Grup 2 - TR1 DAM',
                homepage: 'https://grup2howmuch.dam.inspedralbes.cat',
              },
            },
          },
        ]
      : []),
    ...(process.platform === 'darwin'
      ? [
          {
            name: '@electron-forge/maker-dmg',
            config: {
              icon: path.resolve(__dirname, 'assets', 'icon.icns'),
            },
          },
        ]
      : []),
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
