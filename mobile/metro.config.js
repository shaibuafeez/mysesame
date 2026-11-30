// Default Expo Metro config, plus the website's lib/gd folder: the app reuses its pure helpers
// (lib/gd/book.ts works out a book's best and worst case) and its types, so the phone and the web
// compute the same numbers. Those files import nothing at runtime.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../lib/gd')];
module.exports = config;
